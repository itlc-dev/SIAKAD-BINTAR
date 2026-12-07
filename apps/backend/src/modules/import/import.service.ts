import { BadRequestException, Injectable, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import {
  adalahSmk, FORMAT_IMPOR, KOLOM_IMPOR_SISWA, KOLOM_WAJIB_IMPOR_SISWA,
  type DetailImpor, type ImportBatch, type ImportBarisGagal, type JenisImpor, type StatusImpor, type TerapkanImporResult,
  type UnggahImporResult,
} from '@siakad/shared-types';
import { StringDecoder } from 'node:string_decoder';
import { ApiResult, ok } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { CsvError, CsvStreamParser } from './csv-parser';
import { petakanDapodik, type BarisDapodik } from './dapodik';
import { bacaXlsx, XlsxError } from './xlsx-reader';

/** SEMENTARA: batas dipilih sendiri (belum ada aturan di dokumen). Impor satu angkatan ±300 baris; 20.000 sudah lebih dari seluruh yayasan. */
export const MAKS_BYTE = 10 * 1024 * 1024;
export const MAKS_BARIS = 20_000;
/** Baris per transaksi saat menulis staging (spesifikasi-msbd/11 §5: per 1.000 baris). */
export const UKURAN_POTONG = 1_000;

/** Jenis CSV bertemplat baku. Jenis xlsx (SISWA_DAPODIK) memetakan kolomnya sendiri (`dapodik.ts`). */
const KOLOM: Partial<Record<JenisImpor, { semua: readonly string[]; wajib: readonly string[] }>> = {
  SISWA: { semua: KOLOM_IMPOR_SISWA, wajib: KOLOM_WAJIB_IMPOR_SISWA },
};

type BarisBatch = Prisma.ImportBatchGetPayload<object>;

const keBatch = (b: BarisBatch): ImportBatch => ({
  id: b.id,
  jenis: b.jenis as JenisImpor,
  nama_berkas: b.nama_berkas,
  status: b.status as StatusImpor,
  total_baris: b.total_baris,
  baris_gagal: b.baris_gagal,
  baris_valid: Math.max(0, b.total_baris - b.baris_gagal),
  id_pengunggah: b.id_pengunggah,
  created_at: b.created_at.toISOString(),
  updated_at: b.updated_at.toISOString(),
});

/** Header berkas menjadi nama kolom template: huruf kecil, spasi dan strip menjadi garis bawah. */
export const normalisasiHeader = (h: string): string => h.trim().toLowerCase().replace(/[\s-]+/g, '_');

@Injectable()
export class ImportService {
  constructor(private readonly tenant: TenantPrisma) {}

  /**
   * Membaca CSV dari aliran permintaan (tidak ditampung utuh dan tidak ditulis ke disk), menulis ke staging per 1.000
   * baris dalam transaksi pendek (tidak ada transaksi terbuka selama menunggu klien), lalu menjalankan validasi.
   */
  async unggah(aliran: AsyncIterable<Buffer | string>, jenis: JenisImpor, namaBerkas: string | undefined, user: AuthUser, aktor: Aktor) {
    if (FORMAT_IMPOR[jenis] === 'xlsx') return this.unggahXlsx(aliran, jenis, namaBerkas, user, aktor);
    const { semua, wajib } = KOLOM[jenis]!;
    const batch = await this.tenant.transaksi(aktor, (tx) =>
      tx.importBatch.create({ data: { jenis, nama_berkas: namaBerkas || 'tanpa-nama.csv', id_pengunggah: user.sub } }));
    try {
      const { diabaikan } = await this.baca(aliran, batch.id, semua, wajib, aktor);
      await this.tenant.transaksi(aktor, (tx) => tx.$queryRaw`SELECT sp_validasi_import(${batch.id}::uuid) AS hasil`, { timeout: 120_000 });
      const akhir = await this.tenant.db.importBatch.findFirstOrThrow({ where: { id: batch.id } });
      const hasil: UnggahImporResult = { batch: keBatch(akhir), kolom_diabaikan: diabaikan };
      return ok(hasil, 'Berkas diunggah dan divalidasi');
    } catch (e) {
      await this.tandaiGagal(batch.id, aktor);
      if (e instanceof CsvError) throw new BadRequestException(e.message);
      throw e;
    }
  }

  /**
   * Jalur xlsx (Dapodik). ZIP tidak bisa dibaca bertahap (daftar isinya di ujung berkas), jadi berkas ditampung dulu sampai
   * `MAKS_BYTE`, lalu dibaca, dipetakan, dan ditulis ke staging per 1.000 baris seperti jalur CSV. Tidak ada yang ditulis ke disk.
   */
  private async unggahXlsx(aliran: AsyncIterable<Buffer | string>, jenis: JenisImpor, namaBerkas: string | undefined, user: AuthUser, aktor: Aktor) {
    const batch = await this.tenant.transaksi(aktor, (tx) =>
      tx.importBatch.create({ data: { jenis, nama_berkas: namaBerkas || 'dapodik.xlsx', id_pengunggah: user.sub } }));
    try {
      const buf = await this.tampung(aliran);
      const { baris, kolom_diabaikan } = petakanDapodik(bacaXlsx(buf), { smk: adalahSmk(this.tenant.jenjang) });
      if (baris.length > MAKS_BARIS) throw new PayloadTooLargeException(`Berkas melebihi ${MAKS_BARIS.toLocaleString('id-ID')} baris`);
      for (let i = 0; i < baris.length; i += UKURAN_POTONG) {
        const potong: BarisDapodik[] = baris.slice(i, i + UKURAN_POTONG);
        await this.tenant.transaksi(aktor, (tx) => tx.importBaris.createMany({ data: potong.map((p) => ({ id_batch: batch.id, ...p })) }));
      }
      await this.tenant.transaksi(aktor, (tx) => tx.$queryRaw`SELECT sp_validasi_import(${batch.id}::uuid) AS hasil`, { timeout: 120_000 });
      const akhir = await this.tenant.db.importBatch.findFirstOrThrow({ where: { id: batch.id } });
      const hasil: UnggahImporResult = { batch: keBatch(akhir), kolom_diabaikan };
      return ok(hasil, 'Berkas diunggah dan divalidasi');
    } catch (e) {
      await this.tandaiGagal(batch.id, aktor);
      if (e instanceof XlsxError) throw new BadRequestException(e.message);
      throw e;
    }
  }

  private async tampung(aliran: AsyncIterable<Buffer | string>): Promise<Buffer> {
    const potongan: Buffer[] = [];
    let byte = 0;
    for await (const p of aliran) {
      const buf = typeof p === 'string' ? Buffer.from(p) : p;
      byte += buf.length;
      if (byte > MAKS_BYTE) throw new PayloadTooLargeException(`Berkas melebihi ${MAKS_BYTE / 1024 / 1024} MB`);
      potongan.push(buf);
    }
    return Buffer.concat(potongan);
  }

  private async baca(aliran: AsyncIterable<Buffer | string>, idBatch: string, semua: readonly string[], wajib: readonly string[], aktor: Aktor) {
    let header: string[] | null = null;
    const diabaikan: string[] = [];
    let tulis: { no_baris: number; data: Record<string, string> }[] = [];
    let jumlah = 0;
    let byte = 0;
    const antrean: typeof tulis[] = [];

    const parser = new CsvStreamParser((cells, no) => {
      if (header === null) {
        header = cells.map(normalisasiHeader);
        const ganda = header.filter((h, i) => h !== '' && header!.indexOf(h) !== i);
        if (ganda.length) throw new CsvError(`Header ganda: ${[...new Set(ganda)].join(', ')}`);
        const kurang = wajib.filter((k) => !header!.includes(k));
        if (kurang.length) throw new CsvError(`Kolom wajib tidak ada di header: ${kurang.join(', ')}. Pakai template baku: ${semua.join(', ')}`);
        diabaikan.push(...header.filter((h) => h !== '' && !semua.includes(h)));
        return;
      }
      if (cells.length > header.length && cells.slice(header.length).some((c) => c.trim() !== '')) {
        throw new CsvError(`Baris ${no}: jumlah kolom (${cells.length}) lebih banyak dari header (${header.length})`);
      }
      if (++jumlah > MAKS_BARIS) throw new PayloadTooLargeException(`Berkas melebihi ${MAKS_BARIS.toLocaleString('id-ID')} baris`);
      const data: Record<string, string> = {};
      header.forEach((h, i) => { if (semua.includes(h)) data[h] = cells[i] ?? ''; });
      // no_baris = nomor baris di berkas (header = baris 1), supaya operator menemukan baris yang salah di Excel.
      tulis.push({ no_baris: no, data });
      if (tulis.length >= UKURAN_POTONG) { antrean.push(tulis); tulis = []; }
    });

    const dekoder = new StringDecoder('utf8');
    const kosongkan = async () => {
      while (antrean.length) {
        const potong = antrean.shift()!;
        await this.tenant.transaksi(aktor, (tx) => tx.importBaris.createMany({ data: potong.map((p) => ({ id_batch: idBatch, ...p })) }));
      }
    };
    for await (const potongan of aliran) {
      const buf = typeof potongan === 'string' ? Buffer.from(potongan) : potongan;
      byte += buf.length;
      if (byte > MAKS_BYTE) throw new PayloadTooLargeException(`Berkas melebihi ${MAKS_BYTE / 1024 / 1024} MB`);
      parser.write(dekoder.write(buf));
      await kosongkan(); // menunggu penulisan sebelum membaca potongan berikutnya: tekanan balik alami
    }
    parser.write(dekoder.end());
    parser.end();
    if (tulis.length) antrean.push(tulis);
    await kosongkan();
    if (header === null) throw new CsvError('Berkas kosong');
    if (jumlah === 0) throw new CsvError('Berkas hanya berisi header, tidak ada baris data');
    return { diabaikan };
  }

  /** Batch yang gagal dibaca: baris staging dibuang (tidak berguna), batch tetap tercatat dengan status GAGAL. */
  private async tandaiGagal(idBatch: string, aktor: Aktor) {
    try {
      await this.tenant.transaksi(aktor, async (tx) => {
        await tx.importBaris.deleteMany({ where: { id_batch: idBatch } });
        await tx.importBatch.update({ where: { id: idBatch }, data: { status: 'GAGAL', total_baris: 0, baris_gagal: 0 } });
      });
    } catch {
      // Galat asli yang dilempar ke klien lebih penting daripada galat pembersihan.
    }
  }

  /** Batch di jenjang ini milik pengunggah, atau siapa pun bila AJ/SA. Selain itu 404 (tidak membocorkan keberadaan). */
  private async muat(id: string, user: AuthUser): Promise<BarisBatch> {
    const b = await this.tenant.db.importBatch.findFirst({ where: { id } });
    const boleh = b && (b.id_pengunggah === user.sub || hasRole(user, ['SUPER_ADMIN', 'ADMIN_JENJANG'], this.tenant.jenjang));
    if (!b || !boleh) throw new NotFoundException('Batch impor tidak ditemukan');
    return b;
  }

  async detail(id: string, page = 1, limit = 20, user: AuthUser) {
    const b = await this.muat(id, user);
    const where: Prisma.ImportBarisWhereInput = { id_batch: id, galat: { isEmpty: false } };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.importBaris.findMany({ where, orderBy: { no_baris: 'asc' }, skip: (page - 1) * limit, take: limit }),
      db.importBaris.count({ where }),
    ]);
    const baris: ImportBarisGagal[] = rows.map((r) => ({ no_baris: r.no_baris, data: r.data as Record<string, string>, galat: r.galat }));
    const hasil: DetailImpor = { batch: keBatch(b), baris_gagal: baris };
    // Yang dipaginasi adalah baris_gagal, jadi `meta.total` = jumlah baris gagal.
    return new ApiResult(hasil, 'OK', { page, limit, total, total_pages: Math.ceil(total / limit) });
  }

  async terapkan(id: string, user: AuthUser, aktor: Aktor) {
    await this.muat(id, user);
    // sp_terapkan_import mengunci per jenjang (advisory lock), jadi dua penerapan serentak berjalan bergantian.
    const [baris] = await this.tenant.transaksi(
      aktor,
      (tx) => tx.$queryRaw<{ hasil: { ditambah: number; diperbarui: number; dilewati: number } }[]>`SELECT sp_terapkan_import(${id}::uuid) AS hasil`,
      { timeout: 120_000 },
    );
    if (!baris) throw new BadRequestException('Penerapan tidak menghasilkan ringkasan');
    const akhir = await this.tenant.db.importBatch.findFirstOrThrow({ where: { id } });
    const hasil: TerapkanImporResult = { batch: keBatch(akhir), ...baris.hasil };
    return ok(hasil, 'Impor diterapkan');
  }
}
