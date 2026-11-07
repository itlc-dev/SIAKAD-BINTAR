import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang, StatusVerifikasiBerkas } from '@siakad/shared-types';
import type { Request } from 'express';
import { ok } from '../../common/api-result';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { StorageService } from '../storage/storage.service';
import type { VerifikasiBerkasDto } from './ppdb.dto';
import { PpdbRateLimiter } from './ppdb-rate-limiter';
import { bacaPersyaratan, terlaluBanyak, transaksiYayasan } from './ppdb.shared';

/** Selama status ini berkas masih boleh diunggah, diganti, atau diverifikasi. Setelah diputuskan, berkas dibekukan. */
const MASIH_PROSES = ['DAFTAR', 'VERIFIKASI'];

@Injectable()
export class BerkasService {
  constructor(
    private readonly prisma: PrismaManager,
    private readonly tenant: TenantPrisma,
    private readonly storage: StorageService,
    private readonly limiter: PpdbRateLimiter,
  ) {}

  /**
   * Unggah berkas pendaftar (publik; `id` pendaftar berupa UUID acak yang hanya diterima pendaftar saat mendaftar, jadi
   * berfungsi sebagai tanda kepemilikan). Multipart: field `jenis_berkas` WAJIB dikirim sebelum `file`.
   *
   * Urutan: cek pendaftar dan periode, stream ke R2 (jenis divalidasi sebelum byte pertama lewat `sebelumSimpan`), lalu satu
   * transaksi yang mengunci pendaftar, menautkan objek (`PENDING` -> `ATTACHED`) dan menulis `ppdb_berkas`. Unggah ulang jenis
   * yang sama mengganti berkas lama (yang lama ditandai ORPHANED agar dihapus GC), kecuali berkas lama sudah VALID. Bila
   * transaksi gagal, objek tetap `PENDING` dan dibersihkan GC.
   */
  async unggah(req: Request, idPendaftar: string, ip: string | undefined) {
    if (!this.limiter.izinkan(`berkas:${ip ?? '-'}`)) throw terlaluBanyak();
    const p = await this.prisma.yayasan.ppdbPendaftar.findUnique({
      where: { id: idPendaftar },
      select: {
        status_pendaftaran: true,
        berkas: { select: { jenis_berkas: true, status_verifikasi: true } },
        periode: { select: { status: true, persyaratan: true, unit_jenjang: { select: { kode_jenjang: true } } } },
      },
    });
    if (!p) throw new NotFoundException('Pendaftar tidak ditemukan');
    if (!MASIH_PROSES.includes(p.status_pendaftaran)) throw new ConflictException('Pendaftaran sudah diputuskan, berkas tidak dapat diubah');
    if (p.periode.status !== 'DIBUKA') throw new ConflictException('Periode PPDB sudah ditutup, berkas tidak dapat diunggah');
    const diminta = new Set(bacaPersyaratan(p.periode.persyaratan).map((s) => s.jenis_berkas));

    let jenis = '';
    const { id: idObjek } = await this.storage.upload(req, p.periode.unit_jenjang.kode_jenjang as Jenjang, 'ppdb', {
      sebelumSimpan: (bidang) => {
        jenis = (bidang.jenis_berkas ?? '').trim().toUpperCase();
        if (!jenis) throw new BadRequestException('Field jenis_berkas wajib dikirim sebelum file');
        if (!diminta.has(jenis)) throw new UnprocessableEntityException(`jenis_berkas ${jenis} tidak diminta pada periode ini`);
        if (p.berkas.some((b) => b.jenis_berkas === jenis && b.status_verifikasi === 'VALID')) {
          throw new ConflictException(`Berkas ${jenis} sudah diverifikasi VALID dan tidak dapat diganti`);
        }
      },
    });

    const hasil = await transaksiYayasan(this.prisma, null, async (tx) => {
      const [k] = await tx.$queryRaw<{ status_pendaftaran: string }[]>`
        SELECT status_pendaftaran FROM schema_yayasan.ppdb_pendaftar WHERE id = ${idPendaftar}::uuid FOR UPDATE`;
      if (!k || !MASIH_PROSES.includes(k.status_pendaftaran)) throw new ConflictException('Pendaftaran sudah diputuskan, berkas tidak dapat diubah');
      const lama = await tx.ppdbBerkas.findUnique({ where: { id_ppdb_pendaftar_jenis_berkas: { id_ppdb_pendaftar: idPendaftar, jenis_berkas: jenis } } });
      if (lama?.status_verifikasi === 'VALID') throw new ConflictException(`Berkas ${jenis} sudah diverifikasi VALID dan tidak dapat diganti`);

      await this.storage.attachStorage(tx, idObjek, 'ppdb', idPendaftar);
      if (lama) {
        const b = await tx.ppdbBerkas.update({
          where: { id: lama.id },
          data: { id_storage_object: idObjek, status_verifikasi: 'PENDING', catatan_verifikasi: null, id_verifikator: null, verified_at: null },
        });
        await tx.$executeRaw`
          UPDATE schema_yayasan.storage_objects SET status_berkas = 'ORPHANED', updated_at = now() WHERE id = ${lama.id_storage_object}::uuid`;
        return b;
      }
      return tx.ppdbBerkas.create({ data: { id_ppdb_pendaftar: idPendaftar, id_storage_object: idObjek, jenis_berkas: jenis } });
    });
    return ok(
      { id: hasil.id, jenis_berkas: hasil.jenis_berkas, status_verifikasi: hasil.status_verifikasi as StatusVerifikasiBerkas },
      'Berkas diterima',
    );
  }

  /**
   * Verifikasi oleh admin jenjang. `id_verifikator` dari JWT. DITOLAK wajib bercatatan. Baris pendaftar dikunci `FOR UPDATE`
   * (sama dengan seleksi), dan verifikasi pertama menggeser status DAFTAR -> VERIFIKASI.
   */
  async verifikasi(idBerkas: string, dto: VerifikasiBerkasDto, aktor: Aktor) {
    if (dto.status_verifikasi === 'DITOLAK' && !dto.catatan_verifikasi) {
      throw new UnprocessableEntityException('catatan_verifikasi wajib diisi bila berkas ditolak');
    }
    const status = dto.status_verifikasi as StatusVerifikasiBerkas;
    const baru = await transaksiYayasan(this.prisma, aktor, async (tx) => {
      const [b] = await tx.$queryRaw<{ id_ppdb_pendaftar: string; status_pendaftaran: string }[]>`
        SELECT b.id_ppdb_pendaftar, pd.status_pendaftaran
        FROM schema_yayasan.ppdb_berkas b
        JOIN schema_yayasan.ppdb_pendaftar pd ON pd.id = b.id_ppdb_pendaftar
        JOIN schema_yayasan.ppdb_periode per ON per.id = pd.id_ppdb_periode
        JOIN schema_yayasan.unit_jenjang un ON un.id = per.id_unit_jenjang
        WHERE b.id = ${idBerkas}::uuid AND un.kode_jenjang = ${this.tenant.jenjang} FOR UPDATE OF pd`;
      if (!b) throw new NotFoundException('Berkas tidak ditemukan');
      if (!MASIH_PROSES.includes(b.status_pendaftaran)) {
        throw new ConflictException(`Pendaftar berstatus ${b.status_pendaftaran}: berkas tidak dapat diverifikasi lagi`);
      }
      const row = await tx.ppdbBerkas.update({
        where: { id: idBerkas },
        data:
          status === 'PENDING'
            ? { status_verifikasi: 'PENDING', catatan_verifikasi: dto.catatan_verifikasi ?? null, id_verifikator: null, verified_at: null }
            : { status_verifikasi: status, catatan_verifikasi: dto.catatan_verifikasi ?? null, id_verifikator: aktor.id, verified_at: new Date() },
      });
      if (b.status_pendaftaran === 'DAFTAR') {
        await tx.ppdbPendaftar.update({ where: { id: b.id_ppdb_pendaftar }, data: { status_pendaftaran: 'VERIFIKASI' } });
      }
      return row;
    });
    return ok(
      { id: baru.id, status_verifikasi: baru.status_verifikasi as StatusVerifikasiBerkas, catatan_verifikasi: baru.catatan_verifikasi },
      'Verifikasi berkas disimpan',
    );
  }
}
