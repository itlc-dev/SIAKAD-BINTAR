import { BadRequestException, ForbiddenException, Injectable, NotFoundException, StreamableFile, UnprocessableEntityException } from '@nestjs/common';
import type { AbsensiHarian, BuktiAbsensiHasil, HitungRekapHasil, Jenjang, RekapAbsensi, SimpanAbsensiHasil, StatusKehadiran } from '@siakad/shared-types';
import type { Request } from 'express';
import { ok } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { StorageService } from '../storage/storage.service';
import type { AbsensiHarianQueryDto, HitungRekapDto, RekapAbsensiQueryDto, SimpanAbsensiDto } from './absensi.dto';

type Db = Prisma.TransactionClient;

/** Tanggal `YYYY-MM-DD` menurut WIB (sekolah di Indonesia barat), bukan UTC server. */
export const hariIniWib = (sekarang = new Date()): string => new Date(sekarang.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
const keTanggal = (d: Date): string => d.toISOString().slice(0, 10);
const dariTanggal = (t: string): Date => new Date(`${t}T00:00:00.000Z`);

/** Role yang melihat absensi semua rombel. Selain ini, wali kelas hanya rombel perwaliannya. */
const ROLE_LIHAT_SEMUA = ['SUPER_ADMIN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'GURU_BK'] as const;

/**
 * Modul `absensi` (F3-03 MVP).
 * SEMENTARA: KEP-07 belum diputuskan sekolah. Absensi = harian per rombel, ditulis wali kelas rombel itu atau ADMIN_JENJANG (GAP-13
 * opsi A). Rekap bulanan dihitung `sp_hitung_rekap_absensi` (26_rekap_absensi.sql) oleh tiga jalur dengan rumus yang sama: PUT
 * (siswa yang baru ditulis, transaksi yang sama), job malam `database/scripts/rekap-absensi.mjs` (semua siswa), dan
 * `POST /absensi/rekap/hitung` (koreksi manual AJ). Bukti sakit/izin disimpan lewat StorageService (disk VPS 2, USL-018).
 */
@Injectable()
export class AbsensiService {
  constructor(private readonly tenant: TenantPrisma, private readonly storage: StorageService) {}

  async harian(q: AbsensiHarianQueryDto, user: AuthUser): Promise<AbsensiHarian> {
    const db = this.tenant.db;
    const rombel = await this.rombelBoleh(db, q.id_rombel, user, true);
    await this.periksaTanggal(db, rombel.id_semester, q.tanggal, false);
    const anggota = await this.anggotaAktif(db, q.id_rombel);
    const isian = await db.absensiHarian.findMany({
      where: { tanggal: dariTanggal(q.tanggal), id_siswa: { in: anggota.map((a) => a.id_siswa) } },
      select: { id: true, id_siswa: true, status_kehadiran: true, keterangan: true, id_storage_object_bukti: true },
    });
    const per = new Map(isian.map((a) => [a.id_siswa, a]));
    return {
      id_rombel: rombel.id, nama_rombel: rombel.nama_rombel, tanggal: q.tanggal,
      baris: anggota.map((a) => {
        const x = per.get(a.id_siswa);
        return {
          id_siswa: a.id_siswa, nomor_urut: a.nomor_urut, nis: a.siswa.nis, nama_lengkap: a.siswa.nama_lengkap,
          id: x?.id ?? null, status_kehadiran: (x?.status_kehadiran as StatusKehadiran | undefined) ?? null, keterangan: x?.keterangan ?? null,
          ada_bukti: !!x?.id_storage_object_bukti,
        };
      }),
    };
  }

  async simpan(q: AbsensiHarianQueryDto, dto: SimpanAbsensiDto, user: AuthUser, aktor: Aktor) {
    const ids = dto.items.map((i) => i.id_siswa);
    if (new Set(ids).size !== ids.length) throw new UnprocessableEntityException('Satu siswa muncul lebih dari sekali');
    const [tahun, bulan] = q.tanggal.split('-').map(Number) as [number, number];

    const disimpan = await this.tenant.transaksi(aktor, async (tx) => {
      const rombel = await this.rombelBoleh(tx, q.id_rombel, user, false);
      await this.periksaTanggal(tx, rombel.id_semester, q.tanggal, true);
      const anggota = new Set((await this.anggotaAktif(tx, q.id_rombel)).map((a) => a.id_siswa));
      const asing = ids.filter((id) => !anggota.has(id)).length;
      if (asing) throw new UnprocessableEntityException(`${asing} siswa bukan anggota aktif ${rombel.nama_rombel}`);
      const guru = await tx.guru.findFirst({ where: { id_user: aktor.id, deleted_at: null }, select: { id: true } });

      // Satu pernyataan untuk seluruh rombel: unik (id_siswa, tanggal) menjadikannya upsert.
      const isi = JSON.stringify(dto.items.map((i) => ({ id_siswa: i.id_siswa, status: i.status_kehadiran, ket: i.keterangan?.trim() || null })));
      const n = await tx.$executeRaw`
        INSERT INTO absensi_harian (id_siswa, id_rombel, id_guru_pencatat, tanggal, status_kehadiran, keterangan)
        SELECT x.id_siswa, ${q.id_rombel}::uuid, ${guru?.id ?? null}::uuid, ${q.tanggal}::date, x.status, x.ket
        FROM jsonb_to_recordset(${isi}::jsonb) AS x(id_siswa uuid, status varchar, ket text)
        ON CONFLICT (id_siswa, tanggal) DO UPDATE
          SET status_kehadiran = EXCLUDED.status_kehadiran, keterangan = EXCLUDED.keterangan, id_rombel = EXCLUDED.id_rombel,
              id_guru_pencatat = EXCLUDED.id_guru_pencatat, updated_at = now()`;

      // Rekap bulan itu untuk siswa yang baru ditulis, di transaksi yang sama (rumus: 26_rekap_absensi.sql). Job malam memperbaiki
      // selisih untuk semua siswa.
      await tx.$queryRaw`SELECT sp_hitung_rekap_absensi(${rombel.id_semester}::uuid, ${bulan}::int, ${tahun}::int, ${ids}::uuid[])`;
      return n;
    });
    const hasil: SimpanAbsensiHasil = { disimpan, rekap: { bulan, tahun } };
    return ok(hasil, `Absensi ${disimpan} siswa disimpan`);
  }

  /**
   * Rekap bulanan. Satu dari id_rombel atau id_siswa wajib (kecuali SISWA: selalu dirinya). AJ/KS/BK: semua rombel.
   * WLK: rombel perwaliannya. SIS: dirinya. ORT: anaknya.
   */
  async rekap(q: RekapAbsensiQueryDto, user: AuthUser): Promise<RekapAbsensi[]> {
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;
    const sekarang = hariIniWib();
    const bulan = q.bulan ?? Number(sekarang.slice(5, 7));
    const tahun = q.tahun ?? Number(sekarang.slice(0, 4));
    const where: Prisma.RekapAbsensiBulananWhereInput = { bulan, tahun };

    if (hasRole(user, [...ROLE_LIHAT_SEMUA], jenjang)) {
      if (!q.id_rombel && !q.id_siswa) throw new BadRequestException('Isi id_rombel atau id_siswa');
      if (q.id_rombel) where.id_rombel = q.id_rombel;
      if (q.id_siswa) where.id_siswa = q.id_siswa;
    } else if (hasRole(user, ['WALI_KELAS', 'GURU'], jenjang)) {
      if (!q.id_rombel) throw new BadRequestException('Isi id_rombel');
      await this.rombelBoleh(db, q.id_rombel, user, true);
      where.id_rombel = q.id_rombel;
      if (q.id_siswa) where.id_siswa = q.id_siswa;
    } else if (hasRole(user, ['SISWA'], jenjang)) {
      const siswa = await db.siswa.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
      if (!siswa) throw new ForbiddenException('Akun ini belum terhubung ke data siswa');
      where.id_siswa = siswa.id;
    } else if (hasRole(user, ['ORANG_TUA'], jenjang)) {
      if (!q.id_siswa) throw new BadRequestException('id_siswa wajib untuk orang tua');
      const anak = await db.siswaOrtu.findFirst({ where: { id_siswa: q.id_siswa, orang_tua: { id_user: user.sub } }, select: { id: true } });
      if (!anak) throw new ForbiddenException('Siswa ini bukan anak Anda');
      where.id_siswa = q.id_siswa;
    } else {
      throw new ForbiddenException('Role Anda tidak diizinkan');
    }

    const rows = await db.rekapAbsensiBulanan.findMany({
      where,
      include: { siswa: { select: { nama_lengkap: true, nis: true } }, rombel: { select: { nama_rombel: true } } },
      orderBy: [{ total_alpha: 'desc' }, { siswa: { nama_lengkap: 'asc' } }],
    });
    return rows.map((r) => ({
      id_siswa: r.id_siswa, nama_lengkap: r.siswa.nama_lengkap, nis: r.siswa.nis, id_rombel: r.id_rombel, nama_rombel: r.rombel.nama_rombel,
      bulan: r.bulan, tahun: r.tahun, total_hadir: r.total_hadir, total_sakit: r.total_sakit, total_izin: r.total_izin,
      total_alpha: r.total_alpha, total_hari_efektif: r.total_hari_efektif, persentase_kehadiran: Number(r.persentase_kehadiran),
    }));
  }

  /**
   * Koreksi manual (AJ): hitung ulang rekap semua siswa semester aktif untuk satu bulan. Rumus dan hasil sama dengan job malam
   * (`database/scripts/rekap-absensi.mjs`), karena keduanya memanggil `sp_hitung_rekap_absensi`.
   */
  async hitungUlangRekap(dto: HitungRekapDto, aktor: Aktor) {
    if ((dto.bulan === undefined) !== (dto.tahun === undefined)) throw new BadRequestException('Isi bulan dan tahun bersamaan');
    const sekarang = hariIniWib();
    const bulan = dto.bulan ?? Number(sekarang.slice(5, 7));
    const tahun = dto.tahun ?? Number(sekarang.slice(0, 4));
    const baris = await this.tenant.transaksi(aktor, async (tx) => {
      const aktif = await tx.semester.findMany({ where: { is_active: true }, select: { id: true } });
      if (!aktif.length) throw new UnprocessableEntityException('Tidak ada semester aktif');
      let total = 0;
      for (const sem of aktif) {
        const r = await tx.$queryRaw<{ n: number }[]>`SELECT sp_hitung_rekap_absensi(${sem.id}::uuid, ${bulan}::int, ${tahun}::int) AS n`;
        total += Number(r[0]?.n ?? 0);
      }
      return total;
    });
    const hasil: HitungRekapHasil = { bulan, tahun, baris };
    return ok(hasil, `Rekap ${bulan}/${tahun} dihitung ulang (${baris} baris)`);
  }

  /**
   * Unggah bukti sakit/izin (multipart `file`). Pemeriksaan hak dan status dilakukan SEBELUM byte pertama diunggah (callback
   * `sebelumSimpan`) dan diulang di dalam transaksi yang menautkan objek; unggahan baru menggantikan bukti lama (berkas lama
   * menjadi yatim dan dibersihkan GC). `db` dan `jenjang` dibaca sebelum stream dan diteruskan eksplisit: callback busboy berjalan di
   * luar konteks AsyncLocalStorage, jadi `this.tenant.jenjang` di dalamnya melempar "Route ini belum memakai @JenjangScope()".
   */
  async unggahBukti(req: Request, id: string, user: AuthUser, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const db = this.tenant.db;
    const { id: idObjek } = await this.storage.upload(req, jenjang, 'absensi', {
      sebelumSimpan: async () => {
        await this.periksaBukti(db, id, user, jenjang);
      },
    });
    await this.tenant.transaksi(aktor, async (tx) => {
      await this.periksaBukti(tx, id, user, jenjang);
      await this.storage.attachStorage(tx, idObjek, 'absensi', id);
      await tx.absensiHarian.update({ where: { id }, data: { id_storage_object_bukti: idObjek } });
    });
    const hasil: BuktiAbsensiHasil = { id, ada_bukti: true };
    return ok(hasil, 'Bukti absensi diunggah');
  }

  /** Unduh bukti. Staf: AJ, KS, BK, atau wali kelas rombel itu. Siswa: miliknya. Orang tua: anaknya. */
  async bukaBukti(id: string, user: AuthUser) {
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;
    const rec = await db.absensiHarian.findUnique({ where: { id }, select: { id_siswa: true, id_rombel: true, id_storage_object_bukti: true } });
    if (!rec?.id_storage_object_bukti) throw new NotFoundException('Bukti absensi tidak ditemukan');

    if (hasRole(user, [...ROLE_LIHAT_SEMUA], jenjang)) {
      // boleh melihat semua rombel
    } else if (hasRole(user, ['WALI_KELAS', 'GURU'], jenjang)) {
      await this.rombelBoleh(db, rec.id_rombel, user, true, jenjang);
    } else if (hasRole(user, ['SISWA'], jenjang)) {
      const siswa = await db.siswa.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
      if (siswa?.id !== rec.id_siswa) throw new ForbiddenException('Bukan bukti absensi Anda');
    } else if (hasRole(user, ['ORANG_TUA'], jenjang)) {
      const anak = await db.siswaOrtu.findFirst({ where: { id_siswa: rec.id_siswa, orang_tua: { id_user: user.sub } }, select: { id: true } });
      if (!anak) throw new ForbiddenException('Siswa ini bukan anak Anda');
    } else {
      throw new ForbiddenException('Role Anda tidak diizinkan');
    }

    const b = await this.storage.buka(rec.id_storage_object_bukti);
    return new StreamableFile(b.stream, {
      type: b.mime,
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(b.nama)}`,
      ...(b.ukuran !== null ? { length: b.ukuran } : {}),
    });
  }

  /** Bukti hanya untuk catatan SAKIT atau IZIN pada semester aktif, oleh wali kelas rombel itu atau AJ. */
  private async periksaBukti(db: Db, id: string, user: AuthUser, jenjang: Jenjang) {
    const rec = await db.absensiHarian.findUnique({ where: { id }, select: { id_rombel: true, status_kehadiran: true, tanggal: true } });
    if (!rec) throw new NotFoundException('Catatan absensi tidak ditemukan');
    const rombel = await this.rombelBoleh(db, rec.id_rombel, user, false, jenjang);
    if (rec.status_kehadiran !== 'SAKIT' && rec.status_kehadiran !== 'IZIN') {
      throw new UnprocessableEntityException('Bukti hanya untuk catatan SAKIT atau IZIN');
    }
    await this.periksaTanggal(db, rombel.id_semester, keTanggal(rec.tanggal), false);
  }

  /**
   * Rombel boleh diakses bila user AJ (atau KS/BK untuk baca) atau wali kelas rombel itu (`rombel.id_wali_kelas` = guru user).
   * SEMENTARA: KEP-07. Guru mapel tidak menulis absensi harian (GAP-13 opsi A).
   */
  private async rombelBoleh(db: Db, idRombel: string, user: AuthUser, baca: boolean, jenjang: Jenjang = this.tenant.jenjang) {
    const rombel = await db.rombel.findUnique({
      where: { id: idRombel },
      select: { id: true, nama_rombel: true, id_semester: true, wali_kelas: { select: { id_user: true } } },
    });
    if (!rombel) throw new NotFoundException('Rombel tidak ditemukan');
    const bebas = baca ? [...ROLE_LIHAT_SEMUA] : (['SUPER_ADMIN', 'ADMIN_JENJANG'] as const);
    if (hasRole(user, [...bebas], jenjang)) return rombel;
    if (rombel.wali_kelas?.id_user !== user.sub) throw new ForbiddenException(`Anda bukan wali kelas ${rombel.nama_rombel}`);
    return rombel;
  }

  /** Tanggal wajib di dalam semester rombel, dan semester itu harus aktif. Menulis: tidak boleh di masa depan (WIB). */
  private async periksaTanggal(db: Db, idSemester: string, tanggal: string, tulis: boolean) {
    const s = await db.semester.findUnique({ where: { id: idSemester }, select: { nama: true, is_active: true, tgl_mulai: true, tgl_selesai: true } });
    if (!s?.is_active) throw new UnprocessableEntityException('Absensi hanya untuk rombel semester aktif');
    const mulai = keTanggal(s.tgl_mulai);
    const selesai = keTanggal(s.tgl_selesai);
    if (tanggal < mulai || tanggal > selesai) throw new UnprocessableEntityException(`Tanggal di luar semester aktif (${mulai} s.d. ${selesai})`);
    if (tulis && tanggal > hariIniWib()) throw new UnprocessableEntityException('Absensi tidak bisa diisi untuk tanggal yang akan datang');
  }

  private anggotaAktif(db: Db, idRombel: string) {
    return db.penempatanSiswa.findMany({
      where: { id_rombel: idRombel, status: 'AKTIF', siswa: { deleted_at: null } },
      select: { id_siswa: true, nomor_urut: true, siswa: { select: { nis: true, nama_lengkap: true } } },
      orderBy: [{ nomor_urut: 'asc' }, { siswa: { nama_lengkap: 'asc' } }],
    });
  }
}
