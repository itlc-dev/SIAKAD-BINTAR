import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type {
  HitungRaporHasil, HitungRaporRombelHasil, KeputusanRapor, LegerBarisSiswa, LegerMapelInfo, LegerNilaiMapel, LegerRombel,
  PredikatSikapK13, RaporBarisIntrakurikuler, RaporCatatanSiswa, RaporSikapK13Siswa, RingkasanAntreanRombel, SegarkanAbsensiRaporHasil,
  StatusPdfRapor, StatusRapor,
} from '@siakad/shared-types';
import { hariSemester, kalimatKeputusan, pilihanKeputusan, tingkatAkhirJenjang } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import { pasangAlasanOverridePeriode } from '../../common/periode-override';
import { pastikanSemesterBelumLampau } from '../../common/semester-lampau';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { jalankanPerSiswa, petakanGalatDb } from './galat-db';
import type {
  AjukanRaporDto, AntreanRingkasanQueryDto, BukaPersetujuanRaporDto, CatatanQueryDto, DaftarRaporQueryDto, HitungRaporDto, HitungRombelDto, KembalikanRaporDto,
  LegerQueryDto, SegarkanAbsensiDto, SikapK13QueryDto, SimpanCatatanDto, SimpanSikapK13Dto, UbahDeskripsiDto,
} from './rapor.dto';

type Db = Prisma.TransactionClient;

const ROLE_ADMIN = ['SUPER_ADMIN', 'ADMIN_JENJANG'] as const;
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
/** `kelas.tingkat` bertipe teks ("7", "10"); null bila bukan angka. */
const tingkatAngka = (t: string | null): number | null => (t !== null && /^\d+$/.test(t) ? Number(t) : null);

interface BarisCatatanSql {
  id_siswa: string;
  nomor_urut: number | null;
  nama_lengkap: string;
  catatan_wali_kelas: string | null;
  sakit: number;
  izin: number;
  alpha: number;
  keputusan: KeputusanRapor | null;
  tingkat: string | null;
  semester_ke: number;
  hari_semester: number;
  status_rapor: StatusRapor;
  is_locked: boolean;
  mapel_total: number;
  mapel_lengkap: number;
  mapel_di_bawah_kkm: number;
  mapel_basi?: number;
  mapel_lm_kurang?: number;
  rekap_sakit?: number;
  rekap_izin?: number;
  rekap_alpha?: number;
  catatan_pengembalian?: string | null;
  dikembalikan_pada?: Date | null;
  jenis_kurikulum?: 'MERDEKA' | 'K13' | null;
  predikat_spiritual?: PredikatSikapK13 | null;
  predikat_sosial?: PredikatSikapK13 | null;
  pdf_siap: boolean;
}

/**
 * Modul `rapor` (F5-05 MVP, sprint Putaran 3-4): hitung nilai, daftar rapor, catatan wali kelas, ajukan dan kembalikan.
 * Persetujuan dan PDF ada di `RaporPdfService`. Semua perubahan status dan kunci lewat fungsi SQL SECURITY DEFINER (40_ttd_pdf.sql):
 * `siakad_app` tidak boleh menulis `status_rapor` dan `is_locked` (95_grants.sql). Fungsi SQL juga memeriksa peran dan kepemilikan wali
 * kelas (BT403); pemeriksaan di service memberi pesan lebih awal dan menjaga jalur baca.
 */
@Injectable()
export class RaporService {
  constructor(private readonly tenant: TenantPrisma) {}

  // ─── Hitung (Putaran 3) ──────────────────────────────────────────

  async hitung(dto: HitungRaporDto, user: AuthUser, aktor: Aktor) {
    const jenis = dto.jenis_rapor ?? 'SAS';
    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      const pm = await tx.pengampuMapel.findUnique({
        where: { id: dto.id_pengampu },
        select: { guru: { select: { id_user: true } }, rombel: { select: { wali_kelas: { select: { id_user: true } } } } },
      });
      if (!pm) throw new NotFoundException('Pengampu tidak ditemukan');
      const boleh = hasRole(user, [...ROLE_ADMIN], this.tenant.jenjang)
        || pm.guru.id_user === user.sub || pm.rombel.wali_kelas?.id_user === user.sub;
      if (!boleh) throw new ForbiddenException('Anda bukan pengampu mapel ini atau wali kelas rombelnya');
      await pasangAlasanOverridePeriode(tx, dto.alasan_override);
      const [r] = await tx.$queryRaw<{ hasil: HitungRaporHasil }[]>`
        SELECT sp_hitung_rapor_rombel(${dto.id_pengampu}::uuid, ${jenis}::varchar) AS hasil`;
      return r!.hasil;
    }, { timeout: 30_000 });
    return ok(hasil, `Rapor ${jenis}: ${hasil.dihitung} siswa dihitung, ${hasil.belum_lengkap} belum lengkap, ${hasil.terkunci} terkunci`);
  }

  /**
   * Menghitung semua mapel aktif satu rombel (ADM-20 "Hitung semua"). Wali kelas tidak bisa mendaftar pengampu rombelnya lewat
   * `GET /pengampu` (hanya miliknya), jadi penghitungan massal dilakukan di sini setelah memeriksa kewaliannya. Satu transaksi per mapel.
   */
  async hitungRombel(dto: HitungRombelDto, user: AuthUser, aktor: Aktor) {
    const jenis = dto.jenis_rapor ?? 'SAS';
    await this.bolehKelolaRombel(this.tenant.db, dto.id_rombel, user);
    const pengampu = await this.tenant.db.pengampuMapel.findMany({
      where: { id_rombel: dto.id_rombel, id_semester: dto.id_semester, is_active: true },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    const hasil: HitungRaporRombelHasil = { mapel_total: pengampu.length, mapel_diproses: 0, rapor_dihitung: 0, belum_lengkap: 0, terkunci: 0, gagal: [] };
    for (const p of pengampu) {
      try {
        const r = await this.tenant.transaksi(aktor, async (tx) => {
          await pasangAlasanOverridePeriode(tx, dto.alasan_override);
          const [x] = await tx.$queryRaw<{ hasil: HitungRaporHasil }[]>`SELECT sp_hitung_rapor_rombel(${p.id}::uuid, ${jenis}::varchar) AS hasil`;
          return x!.hasil;
        }, { timeout: 30_000 });
        hasil.mapel_diproses += 1;
        hasil.rapor_dihitung += r.dihitung;
        hasil.belum_lengkap += r.belum_lengkap;
        hasil.terkunci += r.terkunci;
      } catch (e) {
        const g = petakanGalatDb(e);
        if (!g) throw e;
        hasil.gagal.push({ id_pengampu: p.id, pesan: g.pesan, status: g.status });
      }
    }
    return ok(hasil, `${hasil.mapel_diproses} dari ${hasil.mapel_total} mapel dihitung, ${hasil.belum_lengkap} rapor belum lengkap`);
  }

  // ─── Daftar dan deskripsi ────────────────────────────────────────

  /**
   * Rapor satu rombel dari `v_rapor_intrakurikuler` (KEP-12, FITUR-04 / AUD-07).
   * - Admin/KS/WKS atau Wali Kelas rombel tersebut: melihat semua mapel (opsional disaring `id_mata_pelajaran`).
   * - Guru mapel (termasuk multi-role `WALI_KELAS` di rombel lain + `GURU` di rombel ini): hanya melihat mapel yang diampunya pada rombel ini.
   */
  async daftar(q: DaftarRaporQueryDto, user: AuthUser) {
    const db = this.tenant.db;
    const mapelDiizinkan = await this.saringanMapelIntrakurikuler(db, q.id_rombel, q.id_semester, user);
    let filterMapel: string[] | null = mapelDiizinkan;
    if (q.id_mata_pelajaran) {
      if (filterMapel !== null && !filterMapel.includes(q.id_mata_pelajaran)) {
        throw new ForbiddenException('Anda bukan pengampu mata pelajaran ini pada rombel tersebut');
      }
      filterMapel = [q.id_mata_pelajaran];
    }

    const jenis = q.jenis_rapor ?? 'SAS';
    const page = q.page ?? 1;
    const limit = q.limit ?? 500;
    const pakaiFilterMapel = filterMapel !== null;
    const mapelArr = filterMapel ?? [];

    const [baris, total] = await Promise.all([
      db.$queryRaw<(Omit<RaporBarisIntrakurikuler, 'nilai_akhir_angka' | 'kkm' | 'nilai_pengetahuan' | 'nilai_keterampilan'> & {
        nilai_akhir_angka: unknown;
        kkm?: unknown;
        nilai_pengetahuan?: unknown;
        nilai_keterampilan?: unknown;
      })[]>`
        WITH lm_mapel AS (
          SELECT lm.id_mata_pelajaran, count(*)::int AS total_lm
          FROM lingkup_materi lm
          JOIN rombel ro ON ro.id = ${q.id_rombel}::uuid
          JOIN kelas kl ON kl.id = ro.id_kelas
          WHERE lm.tingkat IS NULL OR lm.tingkat = kl.tingkat
          GROUP BY lm.id_mata_pelajaran
        )
        SELECT v.id, v.id_siswa, s.nama_lengkap AS nama_siswa, v.id_mata_pelajaran, v.nama_mapel_rapor, v.kelompok_mapel, v.urutan_rapor, v.jenis_rapor, v.jenis_kurikulum,
               v.nilai_akhir_angka, v.predikat, v.deskripsi_capaian, v.is_locked,
               ri.deskripsi_capaian_otomatis, ri.deskripsi_capaian_custom,
               (ri.deskripsi_capaian_custom IS NOT NULL
                 OR k13.deskripsi_pengetahuan_custom IS NOT NULL
                 OR k13.deskripsi_keterampilan_custom IS NOT NULL) AS is_deskripsi_custom,
               v.kkm, v.nilai_pengetahuan, v.predikat_pengetahuan, v.deskripsi_pengetahuan,
               k13.deskripsi_pengetahuan AS deskripsi_pengetahuan_otomatis, k13.deskripsi_pengetahuan_custom,
               v.nilai_keterampilan, v.predikat_keterampilan, v.deskripsi_keterampilan,
               k13.deskripsi_keterampilan AS deskripsi_keterampilan_otomatis, k13.deskripsi_keterampilan_custom,
               CASE WHEN v.jenis_kurikulum = 'MERDEKA' THEN m.jumlah_lm ELSE NULL END AS jumlah_lm,
               CASE WHEN v.jenis_kurikulum = 'MERDEKA' THEN COALESCE(lmm.total_lm, 0) ELSE NULL END AS total_lm_terdaftar
        FROM v_rapor_intrakurikuler v
        JOIN rapor_intrakurikuler ri ON ri.id = v.id
        JOIN siswa s ON s.id = v.id_siswa
        LEFT JOIN lm_mapel lmm ON v.jenis_kurikulum = 'MERDEKA' AND lmm.id_mata_pelajaran = v.id_mata_pelajaran
        LEFT JOIN rapor_detail_merdeka m ON m.id_rapor = v.id
        LEFT JOIN rapor_detail_k13 k13 ON k13.id_rapor = v.id
        WHERE v.id_rombel = ${q.id_rombel}::uuid
          AND v.id_semester = ${q.id_semester}::uuid
          AND v.jenis_rapor = ${jenis}::varchar
          AND (${!pakaiFilterMapel}::boolean OR v.id_mata_pelajaran = ANY(${mapelArr}::uuid[]))
        ORDER BY s.nama_lengkap, s.id, v.urutan_rapor NULLS LAST, v.nama_mapel_rapor
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      db.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM v_rapor_intrakurikuler v
        WHERE v.id_rombel = ${q.id_rombel}::uuid
          AND v.id_semester = ${q.id_semester}::uuid
          AND v.jenis_rapor = ${jenis}::varchar
          AND (${!pakaiFilterMapel}::boolean OR v.id_mata_pelajaran = ANY(${mapelArr}::uuid[]))`,
    ]);
    const rows: RaporBarisIntrakurikuler[] = baris.map(({ kkm, nilai_pengetahuan, nilai_keterampilan, ...b }) => ({
      ...b,
      nilai_akhir_angka: num(b.nilai_akhir_angka),
      ...(kkm !== undefined ? { kkm: num(kkm) } : {}),
      ...(nilai_pengetahuan !== undefined ? { nilai_pengetahuan: num(nilai_pengetahuan) } : {}),
      ...(nilai_keterampilan !== undefined ? { nilai_keterampilan: num(nilai_keterampilan) } : {}),
    }));
    return paged(rows, page, limit, total[0]?.n ?? 0);
  }

  /** Ringkasan antrean persetujuan rapor per rombel untuk Kepala Sekolah (UX-WF-A12). */
  async antreanRingkasan(q: AntreanRingkasanQueryDto) {
    const rows = await this.tenant.db.$queryRaw<RingkasanAntreanRombel[]>`
      SELECT r.id AS id_rombel,
             r.nama_rombel,
             k.tingkat,
             count(DISTINCT ps.id_siswa)::int AS total_siswa,
             count(DISTINCT ps.id_siswa) FILTER (WHERE c.status_rapor = 'DIAJUKAN')::int AS diajukan,
             count(DISTINCT ps.id_siswa) FILTER (WHERE c.status_rapor = 'DISETUJUI')::int AS disetujui,
             count(DISTINCT ps.id_siswa) FILTER (WHERE COALESCE(c.status_rapor, 'DRAFT') = 'DRAFT')::int AS draft
      FROM rombel r
      JOIN kelas k ON k.id = r.id_kelas
      LEFT JOIN penempatan_siswa ps ON ps.id_rombel = r.id AND ps.status = 'AKTIF'
      LEFT JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL
      LEFT JOIN rapor_catatan c ON c.id_siswa = s.id AND c.id_semester = r.id_semester
      WHERE r.id_semester = ${q.id_semester}::uuid AND r.is_active = true
      GROUP BY r.id, r.nama_rombel, k.tingkat
      ORDER BY diajukan DESC, r.nama_rombel ASC`;
    return ok(rows);
  }

  /**
   * Mengubah deskripsi custom (Merdeka: `deskripsi_capaian_custom`; K13: terpisah `deskripsi_pengetahuan_custom` &
   * `deskripsi_keterampilan_custom`). Anti-deadlock AB-BA (AUD-07): untuk SAS, kunci `rapor_catatan FOR UPDATE` LEBIH DULU
   * daripada `rapor_intrakurikuler FOR UPDATE` agar urutan kunci seragam dengan `sp_setujui_rapor`.
   */
  async ubahDeskripsi(id: string, dto: UbahDeskripsiDto, user: AuthUser, aktor: Aktor) {
    const ubahCapaian = dto.deskripsi_capaian_custom !== undefined;
    const ubahK13 = dto.deskripsi_pengetahuan_custom !== undefined || dto.deskripsi_keterampilan_custom !== undefined;
    if (!ubahCapaian && !ubahK13) {
      throw new BadRequestException('Minimal satu kolom deskripsi harus dikirim');
    }
    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      // Baca kunci non-locking terlebih dulu untuk menentukan urutan lock anti-deadlock AB-BA (AUD-07).
      const [meta] = await tx.$queryRaw<{ id_siswa: string; id_semester: string; jenis_rapor: string }[]>`
        SELECT id_siswa, id_semester, jenis_rapor FROM rapor_intrakurikuler WHERE id = ${id}::uuid`;
      if (!meta) throw new NotFoundException('Rapor tidak ditemukan');

      if (meta.jenis_rapor === 'SAS') {
        const [cat] = await tx.$queryRaw<{ status_rapor: string; is_locked: boolean }[]>`
          SELECT status_rapor, is_locked FROM rapor_catatan
          WHERE id_siswa = ${meta.id_siswa}::uuid AND id_semester = ${meta.id_semester}::uuid
          FOR UPDATE`;
        if (cat?.status_rapor === 'DIAJUKAN') {
          throw new ConflictException('Rapor sedang diajukan ke Kepala Sekolah; minta dikembalikan sebelum mengubah capaian kompetensi');
        }
        if (cat?.is_locked) {
          throw new HttpException('Rapor sudah terkunci dan tidak dapat diubah', 423);
        }
      }

      const [row] = await tx.$queryRaw<{
        id_rombel: string; id_semester: string; id_mata_pelajaran: string; is_locked: boolean; jenis_kurikulum?: string; id_pengampu?: string | null;
      }[]>`
        SELECT id_rombel, id_semester, id_mata_pelajaran, is_locked, jenis_kurikulum, id_pengampu
        FROM rapor_intrakurikuler WHERE id = ${id}::uuid FOR UPDATE`;
      if (!row) throw new NotFoundException('Rapor tidak ditemukan');
      if (row.is_locked) throw new HttpException('Rapor sudah terkunci dan tidak dapat diubah', 423);
      await this.bolehUbahDeskripsi(tx, row.id_rombel, row.id_semester, row.id_mata_pelajaran, row.id_pengampu ?? null, user);
      if (ubahK13 && row.jenis_kurikulum !== 'K13') {
        throw new UnprocessableEntityException('Deskripsi pengetahuan dan keterampilan hanya berlaku untuk rapor Kurikulum 2013');
      }
      await pasangAlasanOverridePeriode(tx, dto.alasan_override);

      let deskripsiCapaian: string | null = null;
      if (ubahCapaian) {
        const normal = dto.deskripsi_capaian_custom?.trim() || null;
        const u = await tx.raporIntrakurikuler.update({
          where: { id },
          data: { deskripsi_capaian_custom: normal },
          select: { id: true, deskripsi_capaian_custom: true, deskripsi_capaian_otomatis: true },
        });
        deskripsiCapaian = u.deskripsi_capaian_custom?.trim() ? u.deskripsi_capaian_custom : u.deskripsi_capaian_otomatis;
      }

      if (!ubahK13) return { id, deskripsi_capaian: deskripsiCapaian };

      const dataK13 = {
        ...(dto.deskripsi_pengetahuan_custom !== undefined
          ? { deskripsi_pengetahuan_custom: dto.deskripsi_pengetahuan_custom?.trim() || null }
          : {}),
        ...(dto.deskripsi_keterampilan_custom !== undefined
          ? { deskripsi_keterampilan_custom: dto.deskripsi_keterampilan_custom?.trim() || null }
          : {}),
      };
      const k13 = await tx.raporDetailK13.update({
        where: { id_rapor: id },
        data: dataK13,
        select: {
          deskripsi_pengetahuan: true, deskripsi_pengetahuan_custom: true,
          deskripsi_keterampilan: true, deskripsi_keterampilan_custom: true,
        },
      });
      return {
        id,
        deskripsi_capaian: deskripsiCapaian,
        deskripsi_pengetahuan: k13.deskripsi_pengetahuan_custom?.trim() ? k13.deskripsi_pengetahuan_custom : k13.deskripsi_pengetahuan,
        deskripsi_keterampilan: k13.deskripsi_keterampilan_custom?.trim() ? k13.deskripsi_keterampilan_custom : k13.deskripsi_keterampilan,
      };
    });
    return ok(hasil, 'Deskripsi rapor diperbarui');
  }

  // ─── Sikap K13 (Spiritual & Sosial) ──────────────────────────────

  /** Daftar sikap spiritual & sosial K13 satu rombel (ADM-20 tab Sikap, ADM-22 pratinjau). */
  async daftarSikapK13(q: SikapK13QueryDto, user: AuthUser) {
    const db = this.tenant.db;
    await this.bolehLihatRombel(db, q.id_rombel, user);
    const rows = await db.$queryRaw<RaporSikapK13Siswa[]>`
      SELECT ps.id_siswa, ps.nomor_urut, s.nama_lengkap,
             sk.predikat_spiritual, sk.deskripsi_spiritual,
             sk.predikat_sosial, sk.deskripsi_sosial,
             COALESCE(c.status_rapor, 'DRAFT') AS status_rapor,
             COALESCE(sk.is_locked, c.is_locked, false) AS is_locked
      FROM penempatan_siswa ps
      JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL
      LEFT JOIN rapor_sikap_k13 sk ON sk.id_siswa = ps.id_siswa AND sk.id_semester = ${q.id_semester}::uuid
      LEFT JOIN rapor_catatan c ON c.id_siswa = ps.id_siswa AND c.id_semester = ${q.id_semester}::uuid
      WHERE ps.id_rombel = ${q.id_rombel}::uuid
      ORDER BY ps.nomor_urut NULLS LAST, s.nama_lengkap`;
    return ok(rows);
  }

  /**
   * Upsert sikap spiritual & sosial K13 satu siswa (`rapor_sikap_k13`). Hanya saat DRAFT; terkunci atau periode SAS ditutup = 423.
   * Memakai INSERT/UPDATE raw berkolom minimal karena `siakad_app` dilarang menulis `is_locked` (95_grants.sql).
   */
  async simpanSikapK13(dto: SimpanSikapK13Dto, user: AuthUser, aktor: Aktor) {
    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      const [k] = await tx.$queryRaw<{ id_rombel: string | null }[]>`
        SELECT id_rombel FROM fn_kelengkapan_rapor(${dto.id_siswa}::uuid, ${dto.id_semester}::uuid)`;
      if (!k?.id_rombel) throw new NotFoundException('Siswa tidak terdaftar di rombel pada semester ini');
      await this.bolehKelolaRombel(tx, k.id_rombel, user);
      await pastikanSemesterBelumLampau(tx, dto.id_semester);

      const catatan = await tx.raporCatatan.findUnique({
        where: { id_siswa_id_semester: { id_siswa: dto.id_siswa, id_semester: dto.id_semester } },
        select: { status_rapor: true, is_locked: true },
      });
      if (catatan?.status_rapor === 'DIAJUKAN') {
        throw new ConflictException('Rapor sedang diajukan. Minta kepala sekolah mengembalikannya sebelum mengubah nilai sikap');
      }
      if (catatan?.is_locked) throw new HttpException('Rapor sudah terkunci dan tidak dapat diubah', 423);

      const lama = await tx.raporSikapK13.findUnique({
        where: { id_siswa_id_semester: { id_siswa: dto.id_siswa, id_semester: dto.id_semester } },
        select: { predikat_spiritual: true, deskripsi_spiritual: true, predikat_sosial: true, deskripsi_sosial: true, is_locked: true },
      });
      if (lama?.is_locked) throw new HttpException('Nilai sikap sudah terkunci dan tidak dapat diubah', 423);

      await pasangAlasanOverridePeriode(tx, dto.alasan_override);

      const predSp = dto.predikat_spiritual !== undefined ? dto.predikat_spiritual : (lama?.predikat_spiritual ?? null);
      const deskSp = dto.deskripsi_spiritual !== undefined ? (dto.deskripsi_spiritual?.trim() || null) : (lama?.deskripsi_spiritual ?? null);
      const predSo = dto.predikat_sosial !== undefined ? dto.predikat_sosial : (lama?.predikat_sosial ?? null);
      const deskSo = dto.deskripsi_sosial !== undefined ? (dto.deskripsi_sosial?.trim() || null) : (lama?.deskripsi_sosial ?? null);

      const [tersimpan] = await tx.$queryRaw<{
        id_siswa: string; id_semester: string;
        predikat_spiritual: PredikatSikapK13 | null; deskripsi_spiritual: string | null;
        predikat_sosial: PredikatSikapK13 | null; deskripsi_sosial: string | null;
      }[]>`
        INSERT INTO rapor_sikap_k13 (id_siswa, id_semester, predikat_spiritual, deskripsi_spiritual, predikat_sosial, deskripsi_sosial)
        VALUES (${dto.id_siswa}::uuid, ${dto.id_semester}::uuid, ${predSp}::varchar, ${deskSp}::text, ${predSo}::varchar, ${deskSo}::text)
        ON CONFLICT (id_siswa, id_semester) DO UPDATE SET
          predikat_spiritual = EXCLUDED.predikat_spiritual,
          deskripsi_spiritual = EXCLUDED.deskripsi_spiritual,
          predikat_sosial = EXCLUDED.predikat_sosial,
          deskripsi_sosial = EXCLUDED.deskripsi_sosial,
          updated_at = now()
        RETURNING id_siswa, id_semester, predikat_spiritual, deskripsi_spiritual, predikat_sosial, deskripsi_sosial`;
      return tersimpan!;
    });
    return ok(hasil, 'Nilai sikap K13 disimpan');
  }

  // ─── Leger Nilai Rombel (Merdeka & K13) ──────────────────────────

  /** Leger nilai satu rombel dari `fn_leger_rombel` + rincian P/K/KKM dari `v_rapor_intrakurikuler`. */
  async leger(q: LegerQueryDto, user: AuthUser) {
    const db = this.tenant.db;
    await this.bolehLihatRombel(db, q.id_rombel, user);
    const jenis = q.jenis_rapor ?? 'SAS';
    const [kurRows, mapelRows, legerRows, detailRows] = await Promise.all([
      db.$queryRaw<{ jenis_kurikulum: 'MERDEKA' | 'K13' | null }[]>`
        SELECT ku.jenis_penilaian AS jenis_kurikulum
        FROM rombel ro
        LEFT JOIN schema_yayasan.kurikulum ku ON ku.id = ro.id_kurikulum
        WHERE ro.id = ${q.id_rombel}::uuid`,
      db.$queryRaw<{ id_mata_pelajaran: string; kode_mapel: string; nama_mapel: string; kkm: unknown }[]>`
        SELECT DISTINCT ON (mp.urutan_rapor, mp.kode_mapel, mp.id)
               mp.id AS id_mata_pelajaran, mp.kode_mapel, COALESCE(mp.nama_rapor, mp.nama_mapel) AS nama_mapel,
               (SELECT MAX(v.kkm) FROM v_rapor_intrakurikuler v
                WHERE v.id_rombel = ${q.id_rombel}::uuid AND v.id_semester = ${q.id_semester}::uuid
                  AND v.jenis_rapor = ${jenis}::varchar AND v.id_mata_pelajaran = mp.id) AS kkm
        FROM pengampu_mapel pm
        JOIN mata_pelajaran mp ON mp.id = pm.id_mata_pelajaran
        WHERE pm.id_rombel = ${q.id_rombel}::uuid AND pm.id_semester = ${q.id_semester}::uuid AND pm.is_active
        ORDER BY mp.urutan_rapor NULLS LAST, mp.kode_mapel, mp.id`,
      db.$queryRaw<{
        nomor_urut: number | null; id_siswa: string; nisn: string | null; nama_lengkap: string;
        jumlah: unknown; rata_rata: unknown; peringkat: unknown; peringkat_unik: unknown;
      }[]>`
        SELECT nomor_urut, id_siswa, nisn, nama_lengkap, jumlah, rata_rata, peringkat, peringkat_unik
        FROM fn_leger_rombel(${q.id_rombel}::uuid, ${jenis}::varchar)`,
      db.$queryRaw<{
        id_siswa: string; kode_mapel: string; nilai_akhir_angka: unknown; predikat: string | null;
        nilai_pengetahuan: unknown; predikat_pengetahuan: string | null;
        nilai_keterampilan: unknown; predikat_keterampilan: string | null; kkm: unknown;
      }[]>`
        SELECT v.id_siswa, mp.kode_mapel, v.nilai_akhir_angka, v.predikat,
               v.nilai_pengetahuan, v.predikat_pengetahuan, v.nilai_keterampilan, v.predikat_keterampilan, v.kkm
        FROM v_rapor_intrakurikuler v
        JOIN mata_pelajaran mp ON mp.id = v.id_mata_pelajaran
        WHERE v.id_rombel = ${q.id_rombel}::uuid AND v.id_semester = ${q.id_semester}::uuid AND v.jenis_rapor = ${jenis}::varchar`,
    ]);

    const petaNilai = new Map<string, Record<string, LegerNilaiMapel>>();
    for (const d of detailRows) {
      const rec = petaNilai.get(d.id_siswa) ?? {};
      rec[d.kode_mapel] = {
        akhir: num(d.nilai_akhir_angka),
        predikat: d.predikat,
        pengetahuan: num(d.nilai_pengetahuan),
        predikat_pengetahuan: d.predikat_pengetahuan,
        keterampilan: num(d.nilai_keterampilan),
        predikat_keterampilan: d.predikat_keterampilan,
        kkm: num(d.kkm),
      };
      petaNilai.set(d.id_siswa, rec);
    }

    const mapel: LegerMapelInfo[] = mapelRows.map((m) => ({
      id_mata_pelajaran: m.id_mata_pelajaran,
      kode_mapel: m.kode_mapel,
      nama_mapel: m.nama_mapel,
      kkm: num(m.kkm),
    }));
    const baris: LegerBarisSiswa[] = legerRows.map((r) => ({
      nomor_urut: r.nomor_urut,
      id_siswa: r.id_siswa,
      nisn: r.nisn,
      nama_lengkap: r.nama_lengkap,
      nilai: petaNilai.get(r.id_siswa) ?? {},
      jumlah: num(r.jumlah),
      rata_rata: num(r.rata_rata),
      peringkat: Number(r.peringkat),
      peringkat_unik: Number(r.peringkat_unik),
    }));
    const data: LegerRombel = {
      id_rombel: q.id_rombel,
      id_semester: q.id_semester,
      jenis_rapor: jenis,
      jenis_kurikulum: kurRows[0]?.jenis_kurikulum ?? null,
      mapel,
      baris,
    };
    return ok(data);
  }

  // ─── Catatan wali kelas ──────────────────────────────────────────

  /**
   * Satu baris per siswa rombel (ADM-20, ADM-22): catatan, kehadiran, keputusan, status, kelengkapan nilai SAS, dan status PDF.
   * Siswa yang catatannya belum dibuat tampil DRAFT dengan kehadiran dijumlah dari `rekap_absensi_bulanan`. Siswa yang sudah pindah
   * rombel karena kenaikan otomatis (KEP-21) tetap tampil di rombel asal selama penempatan lamanya ada.
   */
  async catatan(q: CatatanQueryDto, user: AuthUser) {
    const db = this.tenant.db;
    await this.bolehLihatRombel(db, q.id_rombel, user);
    const baris = await db.$queryRaw<BarisCatatanSql[]>`
      WITH lm_mapel AS (
        SELECT lm.id_mata_pelajaran, count(*)::int AS total_lm
        FROM lingkup_materi lm
        JOIN rombel ro ON ro.id = ${q.id_rombel}::uuid
        JOIN kelas kl ON kl.id = ro.id_kelas
        WHERE lm.tingkat IS NULL OR lm.tingkat = kl.tingkat
        GROUP BY lm.id_mata_pelajaran
      )
      SELECT ps.id_siswa, ps.nomor_urut, s.nama_lengkap, c.catatan_wali_kelas,
             -- Catatan 0/0/0 (bawaan kolom) = belum diisi wali kelas: tampilkan rekap absensi, sama dengan yang dicetak ke PDF.
             CASE WHEN c.sakit + c.izin + c.alpha > 0 THEN c.sakit ELSE COALESCE(rk.sakit, 0)::int END AS sakit,
             CASE WHEN c.sakit + c.izin + c.alpha > 0 THEN c.izin ELSE COALESCE(rk.izin, 0)::int END AS izin,
             CASE WHEN c.sakit + c.izin + c.alpha > 0 THEN c.alpha ELSE COALESCE(rk.alpha, 0)::int END AS alpha,
             COALESCE(rk.sakit, 0)::int AS rekap_sakit,
             COALESCE(rk.izin, 0)::int AS rekap_izin,
             COALESCE(rk.alpha, 0)::int AS rekap_alpha,
             c.keputusan, kl.tingkat, sm.semester_ke, hs.hari_semester,
             COALESCE(c.status_rapor, 'DRAFT') AS status_rapor, COALESCE(c.is_locked, false) AS is_locked,
             k.total AS mapel_total, k.lengkap AS mapel_lengkap, COALESCE(kk.n, 0)::int AS mapel_di_bawah_kkm,
             COALESCE(bs.n, 0)::int AS mapel_basi,
             COALESCE(lmk.n, 0)::int AS mapel_lm_kurang,
             kb.catatan AS catatan_pengembalian, kb.created_at AS dikembalikan_pada,
             ku.jenis_penilaian AS jenis_kurikulum,
             sk.predikat_spiritual, sk.predikat_sosial,
             EXISTS (SELECT 1 FROM rapor_intrakurikuler r WHERE r.id_siswa = ps.id_siswa AND r.id_semester = ${q.id_semester}::uuid
                     AND r.id_storage_object_pdf IS NOT NULL) AS pdf_siap
      FROM penempatan_siswa ps
      JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL
      JOIN rombel ro ON ro.id = ps.id_rombel
      JOIN kelas kl ON kl.id = ro.id_kelas
      JOIN semester sm ON sm.id = ${q.id_semester}::uuid
      CROSS JOIN LATERAL (SELECT fn_hari_semester(sm.id) AS hari_semester) hs
      LEFT JOIN schema_yayasan.kurikulum ku ON ku.id = ro.id_kurikulum
      LEFT JOIN rapor_sikap_k13 sk ON sk.id_siswa = ps.id_siswa AND sk.id_semester = ${q.id_semester}::uuid
      LEFT JOIN rapor_catatan c ON c.id_siswa = ps.id_siswa AND c.id_semester = ${q.id_semester}::uuid
      LEFT JOIN LATERAL (SELECT sum(r.total_sakit) AS sakit, sum(r.total_izin) AS izin, sum(r.total_alpha) AS alpha
                         FROM rekap_absensi_bulanan r WHERE r.id_siswa = ps.id_siswa AND r.id_semester = ${q.id_semester}::uuid) rk ON true
      CROSS JOIN LATERAL fn_kelengkapan_rapor(ps.id_siswa, ${q.id_semester}::uuid) k
      -- BUG-052: mapel yang nilai sumbernya berubah setelah Hitung terakhir.
      LEFT JOIN LATERAL (SELECT count(*)::int AS n FROM fn_rapor_basi(ps.id_siswa, ${q.id_semester}::uuid)) bs ON true
      -- BUG-056: mapel Merdeka yang jumlah LM bernilai kurang dari LM yang dinilai di rombel (blokir)
      -- atau kurang dari total LM terdaftar untuk tingkat rombel (peringatan).
      LEFT JOIN LATERAL (
        SELECT count(*)::int AS n
        FROM rapor_intrakurikuler ri
        JOIN rapor_detail_merdeka dm ON dm.id_rapor = ri.id
        LEFT JOIN lm_mapel lmm ON lmm.id_mata_pelajaran = ri.id_mata_pelajaran
        WHERE ri.id_siswa = ps.id_siswa AND ri.id_semester = ${q.id_semester}::uuid AND ri.jenis_rapor = 'SAS'
          AND (
            EXISTS (SELECT 1 FROM fn_lm_kurang_rapor(ps.id_siswa, ${q.id_semester}::uuid) lk WHERE lk.id_mata_pelajaran = ri.id_mata_pelajaran)
            OR (ri.nilai_akhir_angka IS NOT NULL AND COALESCE(dm.jumlah_lm, 0) < COALESCE(lmm.total_lm, 0))
          )
      ) lmk ON true
      -- BUG-058: catatan pengembalian terakhir kepala sekolah di audit_log selama status masih DRAFT.
      LEFT JOIN LATERAL (
        SELECT a.data_sesudah ->> 'catatan' AS catatan, a.created_at
        FROM schema_yayasan.audit_log a
        WHERE a.aksi = 'KEMBALIKAN_RAPOR' AND a.modul = current_schema()
          AND a.tabel_target = 'rapor_catatan' AND a.id_record_target = c.id
        ORDER BY a.created_at DESC LIMIT 1
      ) kb ON c.id IS NOT NULL AND c.status_rapor = 'DRAFT'
      -- KKM hanya tersimpan per rapor K13 (rapor_detail_k13.kkm); Kurikulum Merdeka tidak punya KKM, jadi hitungannya 0.
      LEFT JOIN LATERAL (SELECT count(*)::int AS n FROM rapor_intrakurikuler ri JOIN rapor_detail_k13 d ON d.id_rapor = ri.id
                         WHERE ri.id_siswa = ps.id_siswa AND ri.id_semester = ${q.id_semester}::uuid AND ri.jenis_rapor = 'SAS'
                           AND d.kkm IS NOT NULL AND ri.nilai_akhir_angka IS NOT NULL AND ri.nilai_akhir_angka < d.kkm) kk ON true
      WHERE ps.id_rombel = ${q.id_rombel}::uuid
      ORDER BY ps.nomor_urut NULLS LAST, s.nama_lengkap`;
    const hasil: RaporCatatanSiswa[] = baris.map((b) => ({
      id_siswa: b.id_siswa,
      nomor_urut: b.nomor_urut,
      nama_lengkap: b.nama_lengkap,
      catatan_wali_kelas: b.catatan_wali_kelas,
      sakit: b.sakit,
      izin: b.izin,
      alpha: b.alpha,
      keputusan: b.keputusan,
      tingkat: tingkatAngka(b.tingkat),
      pilihan_keputusan: pilihanKeputusan(b.semester_ke, tingkatAngka(b.tingkat), tingkatAkhirJenjang(this.tenant.jenjang)),
      hari_semester: b.hari_semester,
      status_rapor: b.status_rapor,
      is_locked: b.is_locked,
      mapel_total: b.mapel_total,
      mapel_lengkap: b.mapel_lengkap,
      mapel_di_bawah_kkm: b.mapel_di_bawah_kkm,
      pdf: statusPdf(b.status_rapor, b.pdf_siap),
      mapel_basi: b.mapel_basi ?? 0,
      mapel_lm_kurang: b.mapel_lm_kurang ?? 0,
      rekap_sakit: b.rekap_sakit ?? b.sakit,
      rekap_izin: b.rekap_izin ?? b.izin,
      rekap_alpha: b.rekap_alpha ?? b.alpha,
      catatan_pengembalian: b.catatan_pengembalian ?? null,
      dikembalikan_pada: b.dikembalikan_pada ? b.dikembalikan_pada.toISOString() : null,
      ...(b.jenis_kurikulum !== undefined ? { jenis_kurikulum: b.jenis_kurikulum } : {}),
      ...(b.predikat_spiritual !== undefined ? { predikat_spiritual: b.predikat_spiritual } : {}),
      ...(b.predikat_sosial !== undefined ? { predikat_sosial: b.predikat_sosial } : {}),
    }));
    return ok(hasil);
  }

  /** Upsert kolom isian `rapor_catatan`. Hanya saat DRAFT (diajukan = minta dikembalikan dulu); terkunci = 423 oleh trigger. */
  async simpanCatatan(dto: SimpanCatatanDto, user: AuthUser, aktor: Aktor) {
    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      const [k] = await tx.$queryRaw<{ id_rombel: string | null }[]>`
        SELECT r.id AS id_rombel
        FROM penempatan_siswa ps
        JOIN rombel r ON r.id = ps.id_rombel
        WHERE ps.id_siswa = ${dto.id_siswa}::uuid AND r.id_semester = ${dto.id_semester}::uuid
        ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC
        LIMIT 1`;
      if (!k?.id_rombel) throw new NotFoundException('Siswa tidak terdaftar di rombel pada semester ini');
      const rombel = await this.bolehKelolaRombel(tx, k.id_rombel, user);
      const ada = await tx.raporCatatan.findUnique({
        where: { id_siswa_id_semester: { id_siswa: dto.id_siswa, id_semester: dto.id_semester } },
        select: { status_rapor: true, sakit: true, izin: true, alpha: true },
      });
      if (ada?.status_rapor === 'DIAJUKAN') throw new ConflictException('Rapor sedang diajukan. Minta kepala sekolah mengembalikannya sebelum mengubah catatan');
      await this.periksaCatatan(tx, dto, k.id_rombel, ada);
      await pasangAlasanOverridePeriode(tx, dto.alasan_override);
      const isian = {
        ...(dto.catatan_wali_kelas !== undefined ? { catatan_wali_kelas: dto.catatan_wali_kelas } : {}),
        ...(dto.sakit !== undefined ? { sakit: dto.sakit } : {}),
        ...(dto.izin !== undefined ? { izin: dto.izin } : {}),
        ...(dto.alpha !== undefined ? { alpha: dto.alpha } : {}),
        ...(dto.keputusan !== undefined ? { keputusan: dto.keputusan } : {}),
      };
      // INSERT mentah dengan kolom seminimal mungkin: Prisma `create`/`upsert` ikut mengirim status_rapor, is_locked, dan created_at,
      // padahal siakad_app sengaja TIDAK boleh menulisnya (95_grants.sql; hanya sp_ajukan/setujui_rapor). Default database yang mengisinya.
      // Kehadiran awal = jumlah `rekap_absensi_bulanan` semester itu (kontrak §1.2, sama dengan yang tampil di ADM-20 sebelum baris ada). Tanpa ini
      // baris baru berisi 0/0/0 (default kolom) dan PDF rapor menulis "0 hari" padahal rekap absensi punya data; PUT parsial (tanpa sakit/izin/alpha) memicunya.
      await tx.$executeRaw`
        INSERT INTO rapor_catatan (id_siswa, id_semester, id_rombel, id_wali_kelas, sakit, izin, alpha)
        SELECT ${dto.id_siswa}::uuid, ${dto.id_semester}::uuid, ${k.id_rombel}::uuid, ${rombel.id_wali_kelas}::uuid,
               COALESCE(sum(r.total_sakit), 0)::int, COALESCE(sum(r.total_izin), 0)::int, COALESCE(sum(r.total_alpha), 0)::int
        FROM (SELECT 1) AS x
        LEFT JOIN rekap_absensi_bulanan r ON r.id_siswa = ${dto.id_siswa}::uuid AND r.id_semester = ${dto.id_semester}::uuid
        ON CONFLICT (id_siswa, id_semester) DO NOTHING`;
      return tx.raporCatatan.update({
        where: { id_siswa_id_semester: { id_siswa: dto.id_siswa, id_semester: dto.id_semester } },
        data: isian,
        select: { id_siswa: true, id_semester: true, catatan_wali_kelas: true, sakit: true, izin: true, alpha: true, keputusan: true, status_rapor: true },
      });
    });
    return ok(hasil, 'Catatan rapor disimpan');
  }

  /**
   * BUG-083/084: keputusan harus sesuai semester dan tingkat (Ganjil tanpa keputusan; Genap NAIK/TINGGAL, kelas akhir LULUS/TINGGAL).
   * BUG-087: sakit + izin + alpha tidak melebihi jumlah hari semester. Database menjaga hal yang sama (fn_cek_keputusan, trg_rapor_catatan_absen);
   * pemeriksaan ini memberi pesan per field lebih awal.
   */
  private async periksaCatatan(
    tx: Db, dto: SimpanCatatanDto, idRombel: string, ada: { sakit: number; izin: number; alpha: number } | null,
  ): Promise<void> {
    const galat: { field: string; message: string }[] = [];
    const [sem] = await tx.$queryRaw<{ semester_ke: number; tgl_mulai: Date; tgl_selesai: Date }[]>`
      SELECT semester_ke, tgl_mulai, tgl_selesai FROM semester WHERE id = ${dto.id_semester}::uuid`;
    if (!sem) throw new NotFoundException('Semester tidak ditemukan');
    if (dto.keputusan) {
      const [r] = await tx.$queryRaw<{ tingkat: string }[]>`
        SELECT k.tingkat FROM rombel ro JOIN kelas k ON k.id = ro.id_kelas WHERE ro.id = ${idRombel}::uuid`;
      const tingkat = tingkatAngka(r?.tingkat ?? null);
      const boleh = pilihanKeputusan(sem.semester_ke, tingkat, tingkatAkhirJenjang(this.tenant.jenjang));
      if (!boleh.includes(dto.keputusan)) {
        galat.push({
          field: 'keputusan',
          message: boleh.length === 0
            ? 'Keputusan kenaikan hanya diisi pada semester Genap'
            : `Keputusan yang sah: ${boleh.map((x) => kalimatKeputusan(x, tingkat)).join(' atau ')}`,
        });
      }
    }
    if (dto.sakit !== undefined || dto.izin !== undefined || dto.alpha !== undefined) {
      const total = (dto.sakit ?? ada?.sakit ?? 0) + (dto.izin ?? ada?.izin ?? 0) + (dto.alpha ?? ada?.alpha ?? 0);
      const hari = hariSemester(sem.tgl_mulai.toISOString().slice(0, 10), sem.tgl_selesai.toISOString().slice(0, 10));
      if (total > hari) galat.push({ field: 'sakit', message: `Jumlah sakit, izin, dan alpha (${total} hari) melebihi jumlah hari semester (${hari} hari)` });
    }
    if (galat.length) throw new UnprocessableEntityException(galat);
  }

  /**
   * Menyegarkan `sakit`, `izin`, `alpha` seluruh baris `rapor_catatan` berstatus `DRAFT` pada satu rombel dari
   * `rekap_absensi_bulanan` terbaru (BUG-057). Baris `DIAJUKAN` dan `DISETUJUI` tidak disentuh.
   */
  async segarkanAbsensi(dto: SegarkanAbsensiDto, user: AuthUser, aktor: Aktor) {
    const diperbarui = await this.tenant.transaksi(aktor, async (tx) => {
      await this.bolehKelolaRombel(tx, dto.id_rombel, user);
      await pasangAlasanOverridePeriode(tx, dto.alasan_override);
      const n = await tx.$executeRaw`
        UPDATE rapor_catatan c
        SET sakit = COALESCE(rk.sakit, 0)::int,
            izin = COALESCE(rk.izin, 0)::int,
            alpha = COALESCE(rk.alpha, 0)::int,
            updated_at = now()
        FROM (
          SELECT ps.id_siswa,
                 COALESCE(sum(r.total_sakit), 0)::int AS sakit,
                 COALESCE(sum(r.total_izin), 0)::int AS izin,
                 COALESCE(sum(r.total_alpha), 0)::int AS alpha
          FROM penempatan_siswa ps
          LEFT JOIN rekap_absensi_bulanan r ON r.id_siswa = ps.id_siswa AND r.id_semester = ${dto.id_semester}::uuid
          WHERE ps.id_rombel = ${dto.id_rombel}::uuid
          GROUP BY ps.id_siswa
        ) rk
        WHERE c.id_siswa = rk.id_siswa AND c.id_semester = ${dto.id_semester}::uuid
          AND c.status_rapor = 'DRAFT' AND NOT c.is_locked
          AND (c.sakit IS DISTINCT FROM rk.sakit OR c.izin IS DISTINCT FROM rk.izin OR c.alpha IS DISTINCT FROM rk.alpha)`;
      return Number(n ?? 0);
    });
    const data: SegarkanAbsensiRaporHasil = { diperbarui };
    return ok(data, diperbarui > 0 ? `Kehadiran ${diperbarui} rapor disegarkan dari rekap absensi` : 'Semua kehadiran rapor DRAFT sudah sesuai rekap absensi');
  }

  // ─── Ajukan dan kembalikan ───────────────────────────────────────

  /** `DRAFT` -> `DIAJUKAN` per siswa. Satu siswa gagal (mis. nilai belum lengkap, 422) tidak membatalkan siswa lain. */
  async ajukan(dto: AjukanRaporDto, aktor: Aktor) {
    return ok(
      await jalankanPerSiswa(dto.id_siswa, async (idSiswa) => {
        await this.tenant.transaksi(aktor, async (tx) => {
          await pasangAlasanOverridePeriode(tx, dto.alasan_override);
          await tx.$queryRaw`SELECT sp_ajukan_rapor(${idSiswa}::uuid, ${dto.id_semester}::uuid)`;
        });
      }),
      'Pengajuan rapor diproses',
    );
  }

  /** `DIAJUKAN` -> `DRAFT` oleh kepala sekolah, catatan wajib (disimpan sebagai baris `audit_log` KEMBALIKAN_RAPOR). */
  async kembalikan(dto: KembalikanRaporDto, aktor: Aktor) {
    return ok(
      await jalankanPerSiswa(dto.id_siswa, async (idSiswa) => {
        await this.tenant.transaksi(aktor, async (tx) => {
          await tx.$queryRaw`SELECT sp_kembalikan_rapor(${idSiswa}::uuid, ${dto.id_semester}::uuid, ${dto.catatan}::text)`;
        });
      }),
      'Pengembalian rapor diproses',
    );
  }

  /**
   * `DISETUJUI` -> `DRAFT` oleh admin jenjang untuk mengoreksi keputusan (sp_buka_persetujuan_rapor). Pemindahan kenaikan dibatalkan dan
   * PDF lama dilepas; ditolak (409) bila siswa sudah punya absensi, nilai, atau rapor di rombel tujuan. Alasan wajib (audit_log).
   */
  async bukaPersetujuan(dto: BukaPersetujuanRaporDto, aktor: Aktor) {
    return ok(
      await jalankanPerSiswa(dto.id_siswa, async (idSiswa) => {
        await this.tenant.transaksi(aktor, async (tx) => {
          await tx.$queryRaw`SELECT sp_buka_persetujuan_rapor(${idSiswa}::uuid, ${dto.id_semester}::uuid, ${dto.alasan}::text)`;
        });
      }),
      'Pembukaan persetujuan rapor diproses',
    );
  }

  // ─── Hak akses rombel ────────────────────────────────────────────

  /**
   * Memeriksa hak baca `GET /rapor/intrakurikuler` berdasar kepemilikan aktual (AUD-07):
   * - Admin/KS/WKS atau Wali Kelas rombel ini -> `null` (semua mapel).
   * - Guru pengampu di rombel ini (termasuk multi-role `WALI_KELAS` di rombel lain) -> array `id_mata_pelajaran` yang diampunya.
   */
  private async saringanMapelIntrakurikuler(db: Db, idRombel: string, idSemester: string, user: AuthUser): Promise<string[] | null> {
    if (hasRole(user, [...ROLE_ADMIN, 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH'], this.tenant.jenjang)) return null;
    const rombel = await db.rombel.findUnique({ where: { id: idRombel }, select: { wali_kelas: { select: { id_user: true } } } });
    if (!rombel) throw new NotFoundException('Rombel tidak ditemukan');
    if (rombel.wali_kelas?.id_user === user.sub) return null;
    const pengampu = await db.pengampuMapel.findMany({
      where: { id_rombel: idRombel, id_semester: idSemester, guru: { id_user: user.sub } },
      select: { id_mata_pelajaran: true },
    });
    if (pengampu.length > 0) return [...new Set(pengampu.map((p) => p.id_mata_pelajaran))];
    throw new ForbiddenException('Anda bukan wali kelas atau pengampu mata pelajaran pada rombel ini');
  }

  /** Membaca: admin, kepala sekolah, wakil, dan wali kelas rombel itu. */
  private async bolehLihatRombel(db: Db, idRombel: string, user: AuthUser): Promise<void> {
    if (hasRole(user, [...ROLE_ADMIN, 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH'], this.tenant.jenjang)) return;
    await this.waliRombel(db, idRombel, user);
  }

  /** Mengubah deskripsi rapor: admin, wali kelas rombel itu, atau guru pengampu mapel tersebut (termasuk fallback pengampu aktif saat ini, AUD-07). */
  private async bolehUbahDeskripsi(
    tx: Db, idRombel: string, idSemester: string, idMapel: string, idPengampu: string | null, user: AuthUser,
  ): Promise<void> {
    if (hasRole(user, [...ROLE_ADMIN], this.tenant.jenjang)) return;
    const rombel = await tx.rombel.findUnique({ where: { id: idRombel }, select: { wali_kelas: { select: { id_user: true } } } });
    if (!rombel) throw new NotFoundException('Rombel tidak ditemukan');
    if (rombel.wali_kelas?.id_user === user.sub) return;
    if (idPengampu) {
      const pm = await tx.pengampuMapel.findUnique({ where: { id: idPengampu }, select: { guru: { select: { id_user: true } } } });
      if (pm?.guru.id_user === user.sub) return;
    }
    const aktif = await tx.pengampuMapel.findFirst({
      where: { id_rombel: idRombel, id_semester: idSemester, id_mata_pelajaran: idMapel, is_active: true, guru: { id_user: user.sub } },
      select: { id: true },
    });
    if (aktif) return;
    throw new ForbiddenException('Anda bukan wali kelas rombel ini atau pengampu mata pelajarannya');
  }

  /** Mengubah: admin dan wali kelas rombel itu (kepala sekolah hanya menyetujui, bukan mengisi). Mengembalikan rombel. */
  private async bolehKelolaRombel(db: Db, idRombel: string, user: AuthUser) {
    const rombel = await db.rombel.findUnique({ where: { id: idRombel }, select: { id_wali_kelas: true, wali_kelas: { select: { id_user: true } } } });
    if (!rombel) throw new NotFoundException('Rombel tidak ditemukan');
    if (hasRole(user, [...ROLE_ADMIN], this.tenant.jenjang)) return rombel;
    if (rombel.wali_kelas?.id_user !== user.sub) throw new ForbiddenException('Anda bukan wali kelas rombel ini');
    return rombel;
  }

  private async waliRombel(db: Db, idRombel: string, user: AuthUser): Promise<void> {
    const rombel = await db.rombel.findUnique({ where: { id: idRombel }, select: { wali_kelas: { select: { id_user: true } } } });
    if (!rombel) throw new NotFoundException('Rombel tidak ditemukan');
    if (rombel.wali_kelas?.id_user !== user.sub) throw new ForbiddenException('Anda bukan wali kelas rombel ini');
  }
}

/** BELUM = belum disetujui; DIPROSES = disetujui tetapi PDF belum dilampirkan; SIAP = PDF ber-QR sudah ATTACHED. */
export function statusPdf(status: StatusRapor, pdfSiap: boolean): StatusPdfRapor {
  if (status !== 'DISETUJUI') return 'BELUM';
  return pdfSiap ? 'SIAP' : 'DIPROSES';
}
