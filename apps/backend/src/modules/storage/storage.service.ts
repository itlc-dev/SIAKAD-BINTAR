import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException, OnModuleInit, Optional, PayloadTooLargeException, ServiceUnavailableException, UnsupportedMediaTypeException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import busboy from 'busboy';
import type { Request } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { Readable } from 'node:stream';
import type { Prisma as JenjangPrisma } from '../../generated/jenjang';
import type { Prisma as YayasanPrisma } from '../../generated/yayasan';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { QueueService } from '../queue/queue.service';
import { BERKAS_STORE, BerkasHilangError, type BerkasStore } from './berkas-store';

export const MIME_DIIZINKAN: ReadonlySet<string> = new Set(['application/pdf', 'image/jpeg', 'image/png']);
export const MAKS_BYTE = 10 * 1024 * 1024;
/** `modul` masuk ke kunci objek, jadi dibatasi ke huruf kecil, angka, garis bawah, dan strip. */
const POLA_MODUL = /^[a-z0-9_-]{1,50}$/;

const TANDA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Tipe berkas dari byte pertamanya (magic bytes), bukan dari klaim klien. Hanya tiga tipe yang diizinkan, jadi tanda tangannya
 * dicek langsung tanpa paket `file-type` (v19+ hanya ESM, sedangkan backend dikompilasi ke CommonJS).
 */
export function deteksiMime(head: Buffer): string | null {
  if (head.length >= 5 && head.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  if (head.length >= TANDA_PNG.length && head.subarray(0, TANDA_PNG.length).equals(TANDA_PNG)) return 'image/png';
  return null;
}

/**
 * Transaksi mana pun yang punya `$executeRaw`: record pemilik berkas bisa di schema jenjang (siswa, surat) atau di
 * schema_yayasan (PPDB). `storage_objects` selalu ada di schema_yayasan dan ditulis dengan nama schema lengkap.
 */
export type TxRaw = Pick<JenjangPrisma.TransactionClient, '$executeRaw'> | Pick<YayasanPrisma.TransactionClient, '$executeRaw'>;

export interface OpsiUnggah {
  /**
   * Dipanggil saat bagian `file` ditemukan, SEBELUM baris `storage_objects` dibuat dan sebelum satu byte pun diunggah.
   * `bidang` berisi field multipart yang dikirim SEBELUM file (urutan multipart menentukan; klien wajib mengirim field dulu).
   * Melempar = unggahan dibatalkan tanpa meninggalkan objek.
   */
  sebelumSimpan?: (bidang: Readonly<Record<string, string>>) => void | Promise<void>;
  /** Mempersempit `MIME_DIIZINKAN` untuk satu jalur unggah, mis. foto profil hanya gambar. Bawaan: semua tipe yang diizinkan. */
  mimeDiizinkan?: ReadonlySet<string>;
}

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly log = new Logger(StorageService.name);

  constructor(
    private readonly prisma: PrismaManager,
    @Inject(BERKAS_STORE) private readonly store: BerkasStore | null,
    @Optional() private readonly queue?: QueueService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.queue) return;
    try {
      await this.queue.jadwalkan('storage-gc', 6 * 60 * 60 * 1000, () => this.garbageCollect());
    } catch (e) {
      this.log.warn(`Gagal menjadwalkan storage-gc: ${(e as Error).message}`);
    }
  }

  private butuhStore(): BerkasStore {
    if (!this.store) throw new ServiceUnavailableException('Penyimpanan berkas belum dikonfigurasi (isi BERKAS_DIR, atau R2_* untuk R2)');
    return this.store;
  }

  /** Terima `jenjang` sebagai argumen: event stream busboy dapat keluar dari konteks AsyncLocalStorage. */
  upload(req: Request, jenjang: Jenjang | 'YAYASAN', modul: string, opsi?: OpsiUnggah): Promise<{ id: string }> {
    const store = this.butuhStore();
    if (!POLA_MODUL.test(modul)) throw new Error(`Nama modul penyimpanan tidak valid: ${modul}`);
    return new Promise((resolve, reject) => {
      let bb: busboy.Busboy;
      try {
        // +1: busboy menandai terpotong saat mencapai batas, jadi berkas tepat 10 MB lolos dan 10 MB + 1 byte terpotong (413).
        bb = busboy({ headers: req.headers, limits: { files: 1, fileSize: MAKS_BYTE + 1, fields: 10, fieldSize: 1024 } });
      } catch {
        reject(new UnsupportedMediaTypeException('Kirim berkas sebagai multipart/form-data'));
        return;
      }
      let adaFile = false;
      let selesai = false;
      const gagal = (e: unknown) => {
        if (!selesai) {
          selesai = true;
          reject(e);
        }
      };
      const bidang: Record<string, string> = {};
      bb.on('field', (nama, nilai) => {
        bidang[nama] = nilai;
      });
      bb.on('file', (_field, file, info) => {
        adaFile = true;
        const jalan = async () => {
          if (opsi?.sebelumSimpan) {
            try {
              await opsi.sebelumSimpan(bidang);
            } catch (e) {
              file.resume();
              throw e;
            }
          }
          return this.proses(store, file, info, jenjang, modul, opsi?.mimeDiizinkan);
        };
        jalan().then((r) => {
          selesai = true;
          resolve(r);
        }, gagal);
      });
      bb.on('error', gagal);
      bb.on('close', () => {
        if (!adaFile) gagal(new BadRequestException('File wajib dikirim'));
      });
      req.pipe(bb);
    });
  }

  private async proses(
    store: BerkasStore,
    file: NodeJS.ReadableStream & { truncated?: boolean },
    info: { filename?: string; mimeType: string },
    jenjang: string,
    modul: string,
    mimeDiizinkan: ReadonlySet<string> = MIME_DIIZINKAN,
  ): Promise<{ id: string }> {
    const mime = info.mimeType;
    if (!MIME_DIIZINKAN.has(mime) || !mimeDiizinkan.has(mime)) {
      file.resume();
      throw new BadRequestException(`Tipe file ${mime} tidak diizinkan`);
    }

    // Intip byte pertama sebelum membuat baris: klaim klien bisa dipalsukan.
    const iter = file[Symbol.asyncIterator]();
    let head: Buffer = Buffer.alloc(0);
    while (head.length < 16) {
      const r = await iter.next();
      if (r.done) break;
      head = Buffer.concat([head, r.value as Buffer]);
    }
    if (deteksiMime(head) !== mime) {
      file.resume();
      throw new BadRequestException('Isi berkas tidak cocok dengan tipe yang dikirim');
    }

    const db = this.prisma.yayasan;
    const id = randomUUID();
    const key = `${jenjang.toLowerCase()}/${modul}/${new Date().getUTCFullYear()}/${id}`;
    const nama = (basename(info.filename ?? '') || 'berkas').slice(0, 255);
    await db.$executeRaw`
      INSERT INTO storage_objects (id, jenjang_unit, r2_bucket, r2_object_key, original_filename, mime_type,
                                   status_berkas, is_immutable_signed_pdf, modul_asal, updated_at)
      VALUES (${id}::uuid, ${jenjang}, ${store.bucket}, ${key}, ${nama}, ${mime}, 'PENDING', FALSE, ${modul}, now())`;

    // SHA-256 dan ukuran dihitung sambil mengalir. Aliran yang melempar membatalkan unggahan (tidak ada objek utuh).
    const hash = createHash('sha256');
    let ukuran = 0;
    // `file.truncated` (bukan event 'limit'): busboy bisa memotong dan memancarkan 'limit' sebelum pendengar terpasang,
    // mis. saat menunggu INSERT di atas, sehingga event saja terlewat.
    const terpotong = () => file.truncated === true;
    const lewat = (c: Buffer) => {
      ukuran += c.length;
      hash.update(c);
      if (terpotong() || ukuran > MAKS_BYTE) throw new PayloadTooLargeException('Ukuran file melebihi 10 MB');
    };
    async function* isi(): AsyncGenerator<Buffer> {
      lewat(head);
      yield head;
      for (;;) {
        const r = await iter.next();
        if (r.done) break;
        lewat(r.value as Buffer);
        yield r.value as Buffer;
      }
      if (terpotong()) throw new PayloadTooLargeException('Ukuran file melebihi 10 MB');
    }

    try {
      await store.simpan(key, Readable.from(isi()), mime);
    } catch (err) {
      file.resume();
      await db.$executeRaw`UPDATE storage_objects SET status_berkas = 'ORPHANED', updated_at = now() WHERE id = ${id}::uuid`;
      throw err;
    }

    await db.$executeRaw`
      UPDATE storage_objects SET sha256_hash = ${hash.digest('hex')}, size_bytes = ${ukuran}, updated_at = now()
      WHERE id = ${id}::uuid`;
    return { id };
  }

  /** Bucket tempat objek baru ditulis. Dipakai sp_setujui_rapor lewat fn_siapkan_pdf_ttd (kolom r2_bucket). 503 bila belum ada penyimpanan. */
  bucketAktif(): string {
    return this.butuhStore().bucket;
  }

  /**
   * Menerima PDF bertanda tangan dari pdf-worker (USL-018 dampak 2) ke objek `PENDING` yang disiapkan `fn_siapkan_pdf_ttd`: kunci objeknya
   * sudah ditetapkan database, jadi pengirim tidak menentukan lokasi. Mengembalikan SHA-256 dan ukuran untuk `sp_lampirkan_pdf_ttd`
   * (dipanggil pemanggil setelah objek tersimpan utuh). PDF yang sudah `ATTACHED` ditolak 409 supaya berkas resmi tidak tertimpa.
   * Isi harus berawalan `%PDF-` (magic bytes) dan paling besar 10 MB.
   */
  async simpanPdfBertanda(id: string, body: Readable): Promise<{ jenjang: string | null; modul: string | null; sha256: string; ukuran: number }> {
    const store = this.butuhStore();
    const baris = await this.prisma.yayasan.$queryRaw<{ r2_object_key: string; jenjang_unit: string | null; modul_asal: string | null; status_berkas: string }[]>`
      SELECT r2_object_key, jenjang_unit, modul_asal, status_berkas FROM storage_objects
      WHERE id = ${id}::uuid AND is_immutable_signed_pdf`;
    const b = baris[0];
    if (!b) throw new NotFoundException('Objek PDF tidak ditemukan');
    if (b.status_berkas !== 'PENDING') throw new ConflictException('PDF ini sudah dilampirkan');

    const iter = body[Symbol.asyncIterator]();
    let head: Buffer = Buffer.alloc(0);
    while (head.length < 16) {
      const r = await iter.next();
      if (r.done) break;
      head = Buffer.concat([head, r.value as Buffer]);
    }
    if (deteksiMime(head) !== 'application/pdf') {
      body.resume();
      throw new BadRequestException('Isi bukan PDF');
    }

    const hash = createHash('sha256');
    let ukuran = 0;
    const lewat = (c: Buffer) => {
      ukuran += c.length;
      hash.update(c);
      if (ukuran > MAKS_BYTE) throw new PayloadTooLargeException('Ukuran PDF melebihi 10 MB');
    };
    async function* isi(): AsyncGenerator<Buffer> {
      lewat(head);
      yield head;
      for (;;) {
        const r = await iter.next();
        if (r.done) break;
        lewat(r.value as Buffer);
        yield r.value as Buffer;
      }
    }
    try {
      await store.simpan(b.r2_object_key, Readable.from(isi()), 'application/pdf');
    } catch (err) {
      body.resume();
      throw err;
    }
    return { jenjang: b.jenjang_unit, modul: b.modul_asal, sha256: hash.digest('hex'), ukuran };
  }

  /**
   * Membuka berkas berstatus `ATTACHED` untuk diunduh. Pemeriksaan HAK AKSES ada di pemanggil (modul pemilik berkas): metode ini hanya
   * tahu id objek. Berkas `PENDING` atau `ORPHANED` dijawab 404 seperti berkas yang tidak ada, supaya status internal tidak bocor.
   */
  async buka(id: string): Promise<{ stream: Readable; mime: string; nama: string; ukuran: number | null }> {
    const store = this.butuhStore();
    const baris = await this.prisma.yayasan.$queryRaw<{ r2_object_key: string; mime_type: string; original_filename: string; size_bytes: bigint | number | null }[]>`
      SELECT r2_object_key, mime_type, original_filename, size_bytes FROM storage_objects
      WHERE id = ${id}::uuid AND status_berkas = 'ATTACHED'`;
    const b = baris[0];
    if (!b) throw new NotFoundException('Berkas tidak ditemukan');
    try {
      return { stream: await store.baca(b.r2_object_key), mime: b.mime_type, nama: b.original_filename, ukuran: b.size_bytes === null ? null : Number(b.size_bytes) };
    } catch (err) {
      if (err instanceof BerkasHilangError) {
        this.log.error(`${err.message} (id ${id})`);
        throw new NotFoundException('Berkas tidak ditemukan');
      }
      throw err;
    }
  }

  /** Dipanggil di dalam `$transaction` (client jenjang atau yayasan) agar atomik dengan record pemilik. */
  async attachStorage(tx: TxRaw, id: string, modul: string, idRecord: string): Promise<void> {
    const n = await tx.$executeRaw`
      UPDATE schema_yayasan.storage_objects
      SET status_berkas = 'ATTACHED', modul_asal = ${modul}, id_record_asal = ${idRecord}::uuid, updated_at = now()
      WHERE id = ${id}::uuid AND status_berkas = 'PENDING' AND sha256_hash IS NOT NULL`;
    if (n !== 1) throw new BadRequestException('Berkas tidak valid atau sudah dipakai');
  }

  /**
   * Job scheduler 02:00 WIB. Baris dihapus dulu: FK RESTRICT mencegah hapus berkas yang masih dirujuk, dan objek R2 hanya
   * dihapus untuk baris yang benar-benar terhapus. Tanpa R2 terkonfigurasi, tidak ada yang dihapus (objek tidak boleh yatim).
   */
  async garbageCollect(): Promise<number> {
    if (!this.store) {
      this.log.warn('GC dilewati: penyimpanan berkas belum dikonfigurasi');
      return 0;
    }
    const db = this.prisma.yayasan;
    await db.$queryRaw`SELECT fn_gc_tandai_orphan()`;
    const kandidat = await db.$queryRaw<{ id: string; r2_object_key: string }[]>`SELECT id, r2_object_key FROM fn_gc_kandidat(500)`;

    const keys: string[] = [];
    for (const k of kandidat) {
      try {
        await db.$executeRaw`DELETE FROM storage_objects WHERE id = ${k.id}::uuid AND status_berkas = 'ORPHANED'`;
        keys.push(k.r2_object_key);
      } catch (err) {
        this.log.warn(`GC melewati ${k.id}, masih dirujuk: ${(err as Error).message}`);
      }
    }
    await this.store.hapus(keys);
    return keys.length;
  }
}
