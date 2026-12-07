import { BadRequestException, ForbiddenException, Injectable, NotFoundException, StreamableFile, UnprocessableEntityException } from '@nestjs/common';
import {
  HARI_NAMA, type AbsensiHarian, type AbsensiMapel, type BuktiAbsensiHasil, type Hari, type HitungRekapHasil, type Jenjang, type KonflikAbsensi,
  type RekapAbsensi, type RiwayatAbsensiItem, type RombelAbsensiSaya, type SesiAbsensiMapel, type SimpanAbsensiHasil,
  type SimpanAbsensiMapelHasil, type StatusKehadiran,
} from '@siakad/shared-types';
import type { Request } from 'express';
import { ok } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import { siswaMilikUser } from '../../common/siswa-milik';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { StorageService } from '../storage/storage.service';
import type {
  AbsensiHarianQueryDto, AbsensiMapelQueryDto, HitungRekapDto, RekapAbsensiQueryDto, RiwayatAbsensiQueryDto,
  SesiAbsensiMapelQueryDto, SimpanAbsensiDto, SimpanAbsensiMapelDto,
} from './absensi.dto';

type Db = Prisma.TransactionClient;

/** Tanggal `YYYY-MM-DD` menurut WIB (sekolah di Indonesia barat), bukan UTC server. */
export const hariIniWib = (sekarang = new Date()): string => new Date(sekarang.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
/** Hari ISO tanggal `YYYY-MM-DD`: 1 = Senin ... 7 = Minggu (sama dengan `slot_jam.hari` untuk 1-6). */
export const hariIso = (tanggal: string): number => {
  const d = new Date(`${tanggal}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
};
const keTanggal = (d: Date): string => d.toISOString().slice(0, 10);
const dariTanggal = (t: string): Date => new Date(`${t}T00:00:00.000Z`);

/** Role yang melihat absensi semua rombel. Selain ini, wali kelas hanya rombel perwaliannya. */
const ROLE_LIHAT_SEMUA = ['SUPER_ADMIN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'GURU_BK'] as const;
/** Role yang menulis absensi rombel/jadwal mana pun. */
const ROLE_TULIS_SEMUA = ['SUPER_ADMIN', 'ADMIN_JENJANG'] as const;

/**
 * Akses rombel untuk buku harian. `baca` membuka KS/BK. `sekretaris` membuka akun sekretaris kelas rombel itu (hanya buku harian:
 * lihat dan simpan; tidak untuk bukti, rekap, atau konflik).
 */
interface OpsiAkses { baca: boolean; sekretaris: boolean }

interface JadwalMuat {
  /** null = sesi riwayat (tanpa jadwal yang berlaku, BUG-095). */
  id: string | null;
  id_pengampu: string;
  id_rombel: string;
  id_slot_jam: string;
  id_semester: string;
  id_mata_pelajaran: string;
  untuk_agama: string | null;
  hari: number;
  jam_ke: number;
  jam_mulai: string;
  jam_selesai: string;
  kode_mapel: string;
  nama_mapel: string;
  nama_guru: string;
  id_user_guru: string;
  nama_rombel: string;
  id_user_wali: string | null;
}

/**
 * Modul `absensi` (F3-03; KEP-25 absensi dua buku, `docs/02_arsitektur/ABSENSI_DUA_BUKU.md`).
 *
 * Buku harian (`absensi_harian`): satu status per siswa per hari, ditulis wali kelas atau akun sekretaris kelas rombel itu, atau
 * ADMIN_JENJANG. Rekap bulanan dihitung `sp_hitung_rekap_absensi` (26_rekap_absensi.sql) oleh tiga jalur dengan rumus yang sama: PUT
 * (siswa yang baru ditulis, transaksi yang sama), job malam `database/scripts/rekap-absensi.mjs` (semua siswa), dan
 * `POST /absensi/rekap/hitung` (koreksi manual AJ). Rapor membaca rekap ini. Bukti sakit/izin lewat StorageService (disk VPS 2, USL-018).
 *
 * Buku mapel (`absensi_mapel`): satu status per siswa per jam pelajaran, ditulis guru pengampu jadwal itu (atau AJ), dengan `alasan`.
 * INDEPENDEN: tidak menyentuh buku harian, rekap, atau rapor. Status yang berbeda dari buku harian dibaca wali kelas lewat
 * `GET /absensi/konflik` (view `v_konflik_absensi`, 27_absensi_mapel.sql).
 */
@Injectable()
export class AbsensiService {
  constructor(private readonly tenant: TenantPrisma, private readonly storage: StorageService) {}

  // ─── Buku harian ─────────────────────────────────────────────────────────────────────────────

  /** Rombel pada semester terpilih (bawaan aktif) yang buku hariannya boleh diisi user: diwalikan (guru) atau akun sekretaris. */
  async rombelSaya(user: AuthUser, idSemester?: string): Promise<RombelAbsensiSaya[]> {
    const rows = await this.tenant.db.rombel.findMany({
      where: {
        ...(idSemester ? { id_semester: idSemester } : { semester: { is_active: true } }),
        OR: [{ wali_kelas: { id_user: user.sub } }, { id_user_sekretaris: user.sub }],
      },
      select: { id: true, nama_rombel: true, id_user_sekretaris: true, wali_kelas: { select: { id_user: true } } },
      orderBy: [{ nama_rombel: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id, nama_rombel: r.nama_rombel, peran: r.wali_kelas?.id_user === user.sub ? 'WALI_KELAS' : 'SEKRETARIS_KELAS',
    }));
  }

  async harian(q: AbsensiHarianQueryDto, user: AuthUser): Promise<AbsensiHarian> {
    const db = this.tenant.db;
    const rombel = await this.rombelBoleh(db, q.id_rombel, user, { baca: true, sekretaris: true });
    const [, anggota] = await Promise.all([
      this.periksaTanggal(db, rombel.id_semester, q.tanggal, false),
      this.anggotaAktif(db, q.id_rombel),
    ]);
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
      const rombel = await this.rombelBoleh(tx, q.id_rombel, user, { baca: false, sekretaris: true });
      await this.periksaTanggal(tx, rombel.id_semester, q.tanggal, true);
      const anggota = new Set((await this.anggotaAktif(tx, q.id_rombel)).map((a) => a.id_siswa));
      const asing = ids.filter((id) => !anggota.has(id)).length;
      if (asing) throw new UnprocessableEntityException(`${asing} siswa bukan anggota aktif ${rombel.nama_rombel}`);
      const guru = await tx.guru.findFirst({ where: { id_user: aktor.id, deleted_at: null }, select: { id: true } });

      // Satu pernyataan untuk seluruh rombel: unik (id_siswa, tanggal) menjadikannya upsert. id_user_pencatat = akun yang menyimpan
      // terakhir (wali kelas, sekretaris, atau admin), karena wali dan sekretaris bisa mengisi hari yang sama.
      const isi = JSON.stringify(dto.items.map((i) => ({ id_siswa: i.id_siswa, status: i.status_kehadiran, ket: i.keterangan?.trim() || null })));
      const n = await tx.$executeRaw`
        INSERT INTO absensi_harian (id_siswa, id_rombel, id_guru_pencatat, id_user_pencatat, tanggal, status_kehadiran, keterangan)
        SELECT x.id_siswa, ${q.id_rombel}::uuid, ${guru?.id ?? null}::uuid, ${aktor.id}::uuid, ${q.tanggal}::date, x.status, x.ket
        FROM jsonb_to_recordset(${isi}::jsonb) AS x(id_siswa uuid, status varchar, ket text)
        ON CONFLICT (id_siswa, tanggal) DO UPDATE
          SET status_kehadiran = EXCLUDED.status_kehadiran, keterangan = EXCLUDED.keterangan, id_rombel = EXCLUDED.id_rombel,
              id_guru_pencatat = EXCLUDED.id_guru_pencatat, id_user_pencatat = EXCLUDED.id_user_pencatat, updated_at = now()`;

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
      if (q.id_rombel) {
        await this.rombelBoleh(db, q.id_rombel, user, { baca: true, sekretaris: false });
        where.id_rombel = q.id_rombel;
        if (q.id_siswa) where.id_siswa = q.id_siswa;
      } else if (hasRole(user, ['SISWA'], jenjang)) {
        const siswa = await db.siswa.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
        if (!siswa) throw new ForbiddenException('Akun ini belum terhubung ke data siswa');
        where.id_siswa = siswa.id;
      } else if (hasRole(user, ['ORANG_TUA'], jenjang)) {
        if (!q.id_siswa) throw new BadRequestException('id_siswa wajib untuk orang tua');
        const anak = await db.siswaOrtu.findFirst({
          where: { id_siswa: q.id_siswa, orang_tua: { id_user: user.sub }, siswa: { deleted_at: null } },
          select: { id: true },
        });
        if (!anak) throw new ForbiddenException('Siswa ini bukan anak Anda');
        where.id_siswa = q.id_siswa;
      } else {
        throw new BadRequestException('Isi id_rombel');
      }
    } else if (hasRole(user, ['SISWA'], jenjang)) {
      const siswa = await db.siswa.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
      if (!siswa) throw new ForbiddenException('Akun ini belum terhubung ke data siswa');
      where.id_siswa = siswa.id;
    } else if (hasRole(user, ['ORANG_TUA'], jenjang)) {
      if (!q.id_siswa) throw new BadRequestException('id_siswa wajib untuk orang tua');
      const anak = await db.siswaOrtu.findFirst({
        where: { id_siswa: q.id_siswa, orang_tua: { id_user: user.sub }, siswa: { deleted_at: null } },
        select: { id: true },
      });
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

  /** Riwayat presensi harian satu bulan untuk SISWA atau ORANG_TUA (ROLE-02). */
  async riwayat(q: RiwayatAbsensiQueryDto, user: AuthUser): Promise<RiwayatAbsensiItem[]> {
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;
    const idSiswa = await siswaMilikUser(db, q.id_siswa, user, jenjang);
    const sekarang = hariIniWib();
    const bulan = q.bulan ?? Number(sekarang.slice(5, 7));
    const tahun = q.tahun ?? Number(sekarang.slice(0, 4));
    const awal = new Date(Date.UTC(tahun, bulan - 1, 1));
    const akhir = new Date(Date.UTC(tahun, bulan, 0));

    const rows = await db.absensiHarian.findMany({
      where: { id_siswa: idSiswa, tanggal: { gte: awal, lte: akhir } },
      select: {
        id: true,
        tanggal: true,
        status_kehadiran: true,
        jam_masuk: true,
        jam_pulang: true,
        keterangan: true,
        id_storage_object_bukti: true,
      },
      orderBy: [{ tanggal: 'desc' }, { id: 'desc' }],
    });

    return rows.map((r) => ({
      id: r.id,
      tanggal: keTanggal(r.tanggal),
      status_kehadiran: r.status_kehadiran as StatusKehadiran,
      jam_masuk: r.jam_masuk,
      jam_pulang: r.jam_pulang,
      keterangan: r.keterangan,
      ada_bukti: Boolean(r.id_storage_object_bukti),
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

  /** Unduh bukti. Staf: AJ, KS, BK, atau wali kelas rombel itu. Siswa: miliknya. Orang tua: anaknya. Sekretaris kelas tidak. */
  async bukaBukti(id: string, user: AuthUser) {
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;
    const rec = await db.absensiHarian.findUnique({ where: { id }, select: { id_siswa: true, id_rombel: true, id_storage_object_bukti: true } });
    if (!rec?.id_storage_object_bukti) throw new NotFoundException('Bukti absensi tidak ditemukan');

    let izinBuka = false;
    if (hasRole(user, [...ROLE_LIHAT_SEMUA], jenjang)) {
      izinBuka = true;
    } else if (hasRole(user, ['WALI_KELAS', 'GURU'], jenjang)) {
      try {
        await this.rombelBoleh(db, rec.id_rombel, user, { baca: true, sekretaris: false }, jenjang);
        izinBuka = true;
      } catch (e) {
        if (!(e instanceof ForbiddenException) || (!hasRole(user, ['SISWA'], jenjang) && !hasRole(user, ['ORANG_TUA'], jenjang))) {
          throw e;
        }
      }
    }
    if (!izinBuka) {
      if (hasRole(user, ['SISWA'], jenjang)) {
        const siswa = await db.siswa.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
        if (siswa?.id === rec.id_siswa) izinBuka = true;
        else if (!hasRole(user, ['ORANG_TUA'], jenjang)) throw new ForbiddenException('Bukan bukti absensi Anda');
      }
      if (!izinBuka && hasRole(user, ['ORANG_TUA'], jenjang)) {
        const anak = await db.siswaOrtu.findFirst({
          where: { id_siswa: rec.id_siswa, orang_tua: { id_user: user.sub }, siswa: { deleted_at: null } },
          select: { id: true },
        });
        if (!anak) throw new ForbiddenException('Siswa ini bukan anak Anda');
        izinBuka = true;
      }
      if (!izinBuka) throw new ForbiddenException('Role Anda tidak diizinkan');
    }

    const b = await this.storage.buka(rec.id_storage_object_bukti);
    return new StreamableFile(b.stream, {
      type: b.mime,
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(b.nama)}`,
      ...(b.ukuran !== null ? { length: b.ukuran } : {}),
    });
  }

  // ─── Buku mapel (KEP-25) ─────────────────────────────────────────────────────────────────────

  /**
   * Jam pelajaran pada hari `tanggal` di semester aktif, beserta jumlah peserta dan yang sudah terisi. GM/WLK: jadwal mengajarnya.
   * AJ: semua jadwal hari itu. Minggu (tanpa slot) = daftar kosong.
   */
  async sesiMapel(q: SesiAbsensiMapelQueryDto, user: AuthUser): Promise<SesiAbsensiMapel[]> {
    const db = this.tenant.db;
    const semua = hasRole(user, [...ROLE_TULIS_SEMUA], this.tenant.jenjang);
    const hari = hariIso(q.tanggal);
    if (hari === 7) return [];
    const rows = await db.$queryRaw<(Omit<SesiAbsensiMapel, 'jumlah_peserta' | 'jumlah_terisi' | 'riwayat'> & { jumlah_peserta: number; jumlah_terisi: number })[]>`
      SELECT j.id AS id_jadwal, j.id_pengampu, j.id_rombel, r.nama_rombel, j.id_slot_jam, sj.jam_ke::int AS jam_ke,
             to_char(sj.jam_mulai, 'HH24:MI') AS jam_mulai, to_char(sj.jam_selesai, 'HH24:MI') AS jam_selesai,
             mp.kode_mapel, mp.nama_mapel, g.nama_lengkap AS nama_guru,
             (SELECT count(*) FROM penempatan_siswa ps JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL
              WHERE ps.id_rombel = j.id_rombel AND ps.status = 'AKTIF'
                AND (mp.untuk_agama IS NULL OR s.agama = mp.untuk_agama))::int AS jumlah_peserta,
             (SELECT count(*) FROM absensi_mapel am
              WHERE am.id_slot_jam = j.id_slot_jam AND am.id_pengampu = j.id_pengampu AND am.tanggal = ${q.tanggal}::date)::int AS jumlah_terisi
      FROM jadwal_pelajaran j
      JOIN semester sm       ON sm.id = j.id_semester AND sm.is_active
      JOIN slot_jam sj       ON sj.id = j.id_slot_jam
      JOIN pengampu_mapel pm ON pm.id = j.id_pengampu
      JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran
      JOIN guru g            ON g.id = j.id_guru
      JOIN rombel r          ON r.id = j.id_rombel
      WHERE sj.hari = ${hari}::int AND ${q.tanggal}::date BETWEEN sm.tgl_mulai AND sm.tgl_selesai
        AND (${semua}::boolean OR g.id_user = ${user.sub}::uuid)
      ORDER BY sj.jam_ke, r.nama_rombel`;
    // BUG-095: presensi yang tercatat pada tanggal ini tetapi jam itu sudah tidak ada di jadwal (jadwal dipindah atau dihapus) tetap tampil
    // sebagai sesi RIWAYAT supaya bisa dilihat dan dikoreksi. Dibaca dari absensi_mapel, bukan dari jadwal yang berlaku sekarang.
    const riwayat = await db.$queryRaw<(Omit<SesiAbsensiMapel, 'jumlah_peserta' | 'jumlah_terisi' | 'id_jadwal' | 'riwayat'> & { jumlah_peserta: number; jumlah_terisi: number })[]>`
      SELECT am.id_pengampu, am.id_rombel, r.nama_rombel, am.id_slot_jam, sj.jam_ke::int AS jam_ke,
             to_char(sj.jam_mulai, 'HH24:MI') AS jam_mulai, to_char(sj.jam_selesai, 'HH24:MI') AS jam_selesai,
             mp.kode_mapel, mp.nama_mapel, g.nama_lengkap AS nama_guru,
             (SELECT count(*) FROM penempatan_siswa ps JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL
              WHERE ps.id_rombel = am.id_rombel AND ps.status = 'AKTIF'
                AND (mp.untuk_agama IS NULL OR s.agama = mp.untuk_agama))::int AS jumlah_peserta,
             count(*)::int AS jumlah_terisi
      FROM absensi_mapel am
      JOIN slot_jam sj       ON sj.id = am.id_slot_jam
      JOIN pengampu_mapel pm ON pm.id = am.id_pengampu
      JOIN semester sm       ON sm.id = pm.id_semester AND sm.is_active
      JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran
      JOIN guru g            ON g.id = pm.id_guru
      JOIN rombel r          ON r.id = am.id_rombel
      WHERE am.tanggal = ${q.tanggal}::date
        AND NOT EXISTS (SELECT 1 FROM jadwal_pelajaran j WHERE j.id_pengampu = am.id_pengampu AND j.id_slot_jam = am.id_slot_jam)
        AND (${semua}::boolean OR g.id_user = ${user.sub}::uuid)
      GROUP BY am.id_pengampu, am.id_rombel, r.nama_rombel, am.id_slot_jam, sj.jam_ke, sj.jam_mulai, sj.jam_selesai, mp.kode_mapel, mp.nama_mapel, mp.untuk_agama, g.nama_lengkap
      ORDER BY sj.jam_ke, r.nama_rombel`;
    const sesi: SesiAbsensiMapel[] = [
      ...rows.map((r) => ({ ...r, riwayat: false, jam_ke: Number(r.jam_ke), jumlah_peserta: Number(r.jumlah_peserta), jumlah_terisi: Number(r.jumlah_terisi) })),
      ...riwayat.map((r) => ({ ...r, id_jadwal: null, riwayat: true, jam_ke: Number(r.jam_ke), jumlah_peserta: Number(r.jumlah_peserta), jumlah_terisi: Number(r.jumlah_terisi) })),
    ];
    return sesi.sort((a, b) => a.jam_ke - b.jam_ke || a.nama_rombel.localeCompare(b.nama_rombel, 'id'));
  }

  async mapel(q: AbsensiMapelQueryDto, user: AuthUser): Promise<AbsensiMapel> {
    const db = this.tenant.db;
    const j = await this.jadwalBoleh(db, q, user, true);
    const [, peserta] = await Promise.all([
      this.periksaTanggalMapel(db, j, q.tanggal, false),
      this.pesertaMapel(db, j),
    ]);
    const idSiswa = peserta.map((p) => p.id_siswa);
    const [isian, harian] = await Promise.all([
      db.absensiMapel.findMany({
        where: { tanggal: dariTanggal(q.tanggal), id_slot_jam: j.id_slot_jam, id_siswa: { in: idSiswa } },
        select: { id: true, id_siswa: true, status_kehadiran: true, alasan: true },
      }),
      // Status buku harian (hanya status, tanpa keterangan dan bukti) supaya guru bisa melihat dan menyalinnya ke isian mapel. Hanya baca:
      // guru pengampu tetap tidak punya GET /absensi/harian, dan buku mapel tidak pernah menulis buku harian.
      db.absensiHarian.findMany({
        where: { tanggal: dariTanggal(q.tanggal), id_siswa: { in: idSiswa } },
        select: { id_siswa: true, status_kehadiran: true },
      }),
    ]);
    const per = new Map(isian.map((a) => [a.id_siswa, a]));
    const perHarian = new Map(harian.map((h) => [h.id_siswa, h.status_kehadiran as StatusKehadiran]));
    const terisi = peserta.filter((p) => per.has(p.id_siswa)).length;
    return {
      sesi: this.keSesi(j, peserta.length, terisi),
      tanggal: q.tanggal,
      baris: peserta.map((p) => {
        const x = per.get(p.id_siswa);
        return {
          id_siswa: p.id_siswa, nomor_urut: p.nomor_urut, nis: p.siswa.nis, nama_lengkap: p.siswa.nama_lengkap,
          id: x?.id ?? null, status_kehadiran: (x?.status_kehadiran as StatusKehadiran | undefined) ?? null, alasan: x?.alasan ?? null,
          status_harian: perHarian.get(p.id_siswa) ?? null,
        };
      }),
    };
  }

  async simpanMapel(q: AbsensiMapelQueryDto, dto: SimpanAbsensiMapelDto, user: AuthUser, aktor: Aktor) {
    const ids = dto.items.map((i) => i.id_siswa);
    if (new Set(ids).size !== ids.length) throw new UnprocessableEntityException('Satu siswa muncul lebih dari sekali');

    const disimpan = await this.tenant.transaksi(aktor, async (tx) => {
      const j = await this.jadwalBoleh(tx, q, user, false);
      await this.periksaTanggalMapel(tx, j, q.tanggal, true);
      const peserta = new Set((await this.pesertaMapel(tx, j)).map((p) => p.id_siswa));
      const asing = ids.filter((id) => !peserta.has(id)).length;
      if (asing) throw new UnprocessableEntityException(`${asing} siswa bukan peserta ${j.nama_mapel} di ${j.nama_rombel}`);

      // Unik (id_siswa, tanggal, id_slot_jam): satu siswa satu status per jam. Tidak menyentuh absensi_harian (buku independen).
      const isi = JSON.stringify(dto.items.map((i) => ({ id_siswa: i.id_siswa, status: i.status_kehadiran, alasan: i.alasan?.trim() || null })));
      return tx.$executeRaw`
        INSERT INTO absensi_mapel (id_siswa, id_rombel, id_pengampu, id_slot_jam, tanggal, status_kehadiran, alasan, id_user_pencatat)
        SELECT x.id_siswa, ${j.id_rombel}::uuid, ${j.id_pengampu}::uuid, ${j.id_slot_jam}::uuid, ${q.tanggal}::date, x.status, x.alasan, ${aktor.id}::uuid
        FROM jsonb_to_recordset(${isi}::jsonb) AS x(id_siswa uuid, status varchar, alasan varchar)
        ON CONFLICT (id_siswa, tanggal, id_slot_jam) DO UPDATE
          SET status_kehadiran = EXCLUDED.status_kehadiran, alasan = EXCLUDED.alasan, id_rombel = EXCLUDED.id_rombel,
              id_pengampu = EXCLUDED.id_pengampu, id_user_pencatat = EXCLUDED.id_user_pencatat, updated_at = now()`;
    });
    const hasil: SimpanAbsensiMapelHasil = { disimpan };
    return ok(hasil, `Presensi mapel ${disimpan} siswa disimpan`);
  }

  // ─── Konflik dua buku (KEP-25) ───────────────────────────────────────────────────────────────

  /**
   * Siswa yang status buku mapelnya berbeda dari buku harian pada tanggal itu (view `v_konflik_absensi`). Untuk ditinjau wali kelas:
   * tidak ada yang diubah otomatis. Wali kelas rombel itu dan AJ (route). Sekretaris kelas tidak.
   */
  async konflik(q: AbsensiHarianQueryDto, user: AuthUser): Promise<KonflikAbsensi[]> {
    const db = this.tenant.db;
    await this.rombelBoleh(db, q.id_rombel, user, { baca: true, sekretaris: false });
    const rows = await db.$queryRaw<{
      id_siswa: string; nama_lengkap: string; nis: string | null; nomor_urut: number | null; status_harian: string; keterangan_harian: string | null;
      id_absensi_mapel: string; jam_ke: number; jam_mulai: string; jam_selesai: string; nama_mapel: string; nama_guru: string;
      status_mapel: string; alasan: string | null;
    }[]>`
      SELECT k.id_siswa, s.nama_lengkap, s.nis, ps.nomor_urut, k.status_harian, k.keterangan_harian, k.id_absensi_mapel,
             k.jam_ke::int AS jam_ke, to_char(k.jam_mulai, 'HH24:MI') AS jam_mulai, to_char(k.jam_selesai, 'HH24:MI') AS jam_selesai,
             k.nama_mapel, k.nama_guru, k.status_mapel, k.alasan
      FROM v_konflik_absensi k
      JOIN siswa s ON s.id = k.id_siswa
      LEFT JOIN penempatan_siswa ps ON ps.id_siswa = k.id_siswa AND ps.id_rombel = k.id_rombel AND ps.status = 'AKTIF'
      WHERE k.id_rombel = ${q.id_rombel}::uuid AND k.tanggal = ${q.tanggal}::date
      ORDER BY ps.nomor_urut NULLS LAST, s.nama_lengkap, k.jam_ke`;
    const per = new Map<string, KonflikAbsensi>();
    for (const r of rows) {
      let k = per.get(r.id_siswa);
      if (!k) {
        k = {
          id_siswa: r.id_siswa, nomor_urut: r.nomor_urut, nis: r.nis, nama_lengkap: r.nama_lengkap,
          status_harian: r.status_harian as StatusKehadiran, keterangan_harian: r.keterangan_harian, mapel: [],
        };
        per.set(r.id_siswa, k);
      }
      k.mapel.push({
        id_absensi_mapel: r.id_absensi_mapel, jam_ke: Number(r.jam_ke), jam_mulai: r.jam_mulai, jam_selesai: r.jam_selesai,
        nama_mapel: r.nama_mapel, nama_guru: r.nama_guru, status_kehadiran: r.status_mapel as StatusKehadiran, alasan: r.alasan,
      });
    }
    return [...per.values()];
  }

  // ─── Pemeriksaan ─────────────────────────────────────────────────────────────────────────────

  /** Bukti hanya untuk catatan SAKIT atau IZIN pada semester aktif, oleh wali kelas rombel itu atau AJ. */
  private async periksaBukti(db: Db, id: string, user: AuthUser, jenjang: Jenjang) {
    const rec = await db.absensiHarian.findUnique({ where: { id }, select: { id_rombel: true, status_kehadiran: true, tanggal: true } });
    if (!rec) throw new NotFoundException('Catatan absensi tidak ditemukan');
    const rombel = await this.rombelBoleh(db, rec.id_rombel, user, { baca: false, sekretaris: false }, jenjang);
    if (rec.status_kehadiran !== 'SAKIT' && rec.status_kehadiran !== 'IZIN') {
      throw new UnprocessableEntityException('Bukti hanya untuk catatan SAKIT atau IZIN');
    }
    await this.periksaTanggal(db, rombel.id_semester, keTanggal(rec.tanggal), false);
  }

  /**
   * Rombel boleh diakses bila user AJ (atau KS/BK untuk baca), wali kelas rombel itu (`rombel.id_wali_kelas` = guru user), atau,
   * bila `sekretaris`, akun sekretaris yang ditautkan ke rombel itu (`rombel.id_user_sekretaris` = user).
   */
  private async rombelBoleh(db: Db, idRombel: string, user: AuthUser, opsi: OpsiAkses, jenjang: Jenjang = this.tenant.jenjang) {
    const rombel = await db.rombel.findUnique({
      where: { id: idRombel },
      select: { id: true, nama_rombel: true, id_semester: true, id_user_sekretaris: true, wali_kelas: { select: { id_user: true } } },
    });
    if (!rombel) throw new NotFoundException('Rombel tidak ditemukan');
    const bebas = opsi.baca ? [...ROLE_LIHAT_SEMUA] : [...ROLE_TULIS_SEMUA];
    if (hasRole(user, bebas, jenjang)) return rombel;
    if (rombel.wali_kelas?.id_user === user.sub) return rombel;
    if (opsi.sekretaris && rombel.id_user_sekretaris === user.sub) return rombel;
    throw new ForbiddenException(`Anda bukan wali kelas${opsi.sekretaris ? ' atau sekretaris' : ''} ${rombel.nama_rombel}`);
  }

  /**
   * Jadwal boleh diakses: menulis = guru pengampu jadwal itu atau AJ. Membaca juga KS/BK dan wali kelas rombel itu.
   * Hanya jadwal semester aktif yang dimuat lengkap; selain itu 422.
   */
  private async jadwalBoleh(db: Db, ref: { id_jadwal?: string; id_pengampu?: string; id_slot_jam?: string }, user: AuthUser, baca: boolean): Promise<JadwalMuat> {
    if (!ref.id_jadwal && !(ref.id_pengampu && ref.id_slot_jam)) {
      throw new BadRequestException('Isi id_jadwal, atau id_pengampu dan id_slot_jam untuk sesi riwayat');
    }
    const idJadwal = ref.id_jadwal ?? null;
    // BUG-095: sesi riwayat (jam yang jadwalnya sudah dipindah). Hanya pasangan pengampu + slot yang masih punya jadwal atau punya presensi
    // yang bisa dibuka, supaya tidak menjadi jalan menulis presensi untuk jam yang tidak pernah ada.
    const [j] = idJadwal ? await db.$queryRaw<(JadwalMuat & { aktif: boolean })[]>`
      SELECT j.id, j.id_pengampu, j.id_rombel, j.id_slot_jam, j.id_semester, pm.id_mata_pelajaran, mp.untuk_agama,
             sj.hari::int AS hari, sj.jam_ke::int AS jam_ke, to_char(sj.jam_mulai, 'HH24:MI') AS jam_mulai, to_char(sj.jam_selesai, 'HH24:MI') AS jam_selesai,
             mp.kode_mapel, mp.nama_mapel, g.nama_lengkap AS nama_guru, g.id_user AS id_user_guru, r.nama_rombel,
             w.id_user AS id_user_wali, sm.is_active AS aktif
      FROM jadwal_pelajaran j
      JOIN slot_jam sj       ON sj.id = j.id_slot_jam
      JOIN pengampu_mapel pm ON pm.id = j.id_pengampu
      JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran
      JOIN guru g            ON g.id = j.id_guru
      JOIN rombel r          ON r.id = j.id_rombel
      JOIN semester sm       ON sm.id = j.id_semester
      LEFT JOIN guru w       ON w.id = r.id_wali_kelas
      WHERE j.id = ${idJadwal}::uuid` : await db.$queryRaw<(JadwalMuat & { aktif: boolean })[]>`
      SELECT NULL::uuid AS id, pm.id AS id_pengampu, pm.id_rombel, sj.id AS id_slot_jam, pm.id_semester, pm.id_mata_pelajaran, mp.untuk_agama,
             sj.hari::int AS hari, sj.jam_ke::int AS jam_ke, to_char(sj.jam_mulai, 'HH24:MI') AS jam_mulai, to_char(sj.jam_selesai, 'HH24:MI') AS jam_selesai,
             mp.kode_mapel, mp.nama_mapel, g.nama_lengkap AS nama_guru, g.id_user AS id_user_guru, r.nama_rombel,
             w.id_user AS id_user_wali, sm.is_active AS aktif
      FROM pengampu_mapel pm
      JOIN slot_jam sj       ON sj.id = ${ref.id_slot_jam ?? null}::uuid AND sj.id_semester = pm.id_semester
      JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran
      JOIN guru g            ON g.id = pm.id_guru
      JOIN rombel r          ON r.id = pm.id_rombel
      JOIN semester sm       ON sm.id = pm.id_semester
      LEFT JOIN guru w       ON w.id = r.id_wali_kelas
      WHERE pm.id = ${ref.id_pengampu ?? null}::uuid
        AND (EXISTS (SELECT 1 FROM jadwal_pelajaran jp WHERE jp.id_pengampu = pm.id AND jp.id_slot_jam = sj.id)
             OR EXISTS (SELECT 1 FROM absensi_mapel am WHERE am.id_pengampu = pm.id AND am.id_slot_jam = sj.id))`;
    if (!j) throw new NotFoundException(idJadwal ? 'Jadwal tidak ditemukan' : 'Jam pelajaran ini tidak ada di jadwal maupun riwayat presensi');
    const jenjang = this.tenant.jenjang;
    const boleh = hasRole(user, baca ? [...ROLE_LIHAT_SEMUA] : [...ROLE_TULIS_SEMUA], jenjang)
      || j.id_user_guru === user.sub
      || (baca && j.id_user_wali === user.sub);
    if (!boleh) throw new ForbiddenException(`Anda bukan pengampu ${j.nama_mapel} di ${j.nama_rombel}`);
    if (!j.aktif) throw new UnprocessableEntityException('Presensi mapel hanya untuk jadwal semester aktif');
    return { ...j, hari: Number(j.hari), jam_ke: Number(j.jam_ke) };
  }

  /** Tanggal wajib di dalam semester rombel, dan semester itu harus aktif. Menulis: tidak boleh masa depan (WIB), Minggu, atau hari tanpa jam pelajaran (BUG-118). */
  private async periksaTanggal(db: Db, idSemester: string, tanggal: string, tulis: boolean) {
    const s = await db.semester.findUnique({ where: { id: idSemester }, select: { nama: true, is_active: true, tgl_mulai: true, tgl_selesai: true } });
    if (!s?.is_active) throw new UnprocessableEntityException('Absensi hanya untuk rombel semester aktif');
    const mulai = keTanggal(s.tgl_mulai);
    const selesai = keTanggal(s.tgl_selesai);
    if (tanggal < mulai || tanggal > selesai) throw new UnprocessableEntityException(`Tanggal di luar semester aktif (${mulai} s.d. ${selesai})`);
    if (!tulis) return;
    if (tanggal > hariIniWib()) throw new UnprocessableEntityException('Absensi tidak bisa diisi untuk tanggal yang akan datang');
    const hari = hariIso(tanggal);
    if (hari === 7) throw new UnprocessableEntityException('Presensi tidak bisa diisi pada hari Minggu');
    const adaJam = await db.slotJam.count({ where: { id_semester: idSemester, hari, jenis: 'PELAJARAN' } });
    if (adaJam === 0) {
      throw new UnprocessableEntityException(`Presensi tidak bisa diisi pada hari ${HARI_NAMA[hari as Hari] ?? tanggal}: tidak ada jam pelajaran`);
    }
  }

  /** Aturan buku harian ditambah: tanggal harus jatuh pada hari jam pelajaran itu (roster). Trigger 27_absensi_mapel.sql menjaga hal yang sama. */
  private async periksaTanggalMapel(db: Db, j: JadwalMuat, tanggal: string, tulis: boolean) {
    await this.periksaTanggal(db, j.id_semester, tanggal, tulis);
    if (hariIso(tanggal) !== j.hari) {
      throw new UnprocessableEntityException(`Tanggal ${tanggal} bukan hari jam pelajaran ini (jam ke-${j.jam_ke} ${j.nama_mapel})`);
    }
  }

  private anggotaAktif(db: Db, idRombel: string) {
    return db.penempatanSiswa.findMany({
      where: { id_rombel: idRombel, status: 'AKTIF', siswa: { deleted_at: null } },
      select: { id_siswa: true, nomor_urut: true, siswa: { select: { nis: true, nama_lengkap: true } } },
      orderBy: [{ nomor_urut: 'asc' }, { siswa: { nama_lengkap: 'asc' } }],
    });
  }

  /** Peserta jam pelajaran: anggota AKTIF rombel; mapel agama hanya siswa yang agamanya sama (aturan rapor, 20_rapor.sql). */
  private pesertaMapel(db: Db, j: JadwalMuat) {
    return db.penempatanSiswa.findMany({
      where: { id_rombel: j.id_rombel, status: 'AKTIF', siswa: { deleted_at: null, ...(j.untuk_agama ? { agama: j.untuk_agama } : {}) } },
      select: { id_siswa: true, nomor_urut: true, siswa: { select: { nis: true, nama_lengkap: true } } },
      orderBy: [{ nomor_urut: 'asc' }, { siswa: { nama_lengkap: 'asc' } }],
    });
  }

  private keSesi(j: JadwalMuat, jumlahPeserta: number, jumlahTerisi: number): SesiAbsensiMapel {
    return {
      id_jadwal: j.id, riwayat: j.id === null, id_pengampu: j.id_pengampu, id_rombel: j.id_rombel, nama_rombel: j.nama_rombel, id_slot_jam: j.id_slot_jam,
      jam_ke: j.jam_ke, jam_mulai: j.jam_mulai, jam_selesai: j.jam_selesai, kode_mapel: j.kode_mapel, nama_mapel: j.nama_mapel,
      nama_guru: j.nama_guru, jumlah_peserta: jumlahPeserta, jumlah_terisi: jumlahTerisi,
    };
  }
}
