import {
  BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException, UnprocessableEntityException,
} from '@nestjs/common';
import type {
  ApiFieldError, BarisNilai, FormatifGrid, JenisKurikulum, JenisSumatif, KolomSumatif, PengampuNilaiInfo, PeriodeInputNilai, SelNilai,
  SelTersimpan, SimpanNilaiHasil, SumatifGrid,
} from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import { pasangAlasanOverridePeriode } from '../../common/periode-override';
import { pastikanSemesterBelumLampau } from '../../common/semester-lampau';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type {
  CreatePeriodeInputDto, FormatifQueryDto, GridQueryDto, ListPeriodeInputQueryDto, SimpanFormatifDto, SimpanSumatifDto,
} from './penilaian.dto';

type Db = Prisma.TransactionClient;

/** Role yang boleh menulis nilai pengampu mana pun di jenjangnya (koreksi admin; periode input juga ditembus, 25_periode_input.sql). */
const ROLE_ADMIN_NILAI = ['SUPER_ADMIN', 'ADMIN_JENJANG'] as const;
/** Role yang boleh membaca grid semua pengampu. */
const ROLE_LIHAT_NILAI = [...ROLE_ADMIN_NILAI, 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH'] as const;

/** Kunci sel grid sumatif: `SLM:<id_tp>`, `STS`, `SAS` (shared-types `KolomSumatif.kunci`). */
export const kunciSumatif = (jenis: string, idTp: string | null): string => (jenis === 'SLM' ? `SLM:${idTp ?? ''}` : jenis);
const fieldSel = (idSiswa: string, kunci: string) => `nilai[${idSiswa}][${kunci}]`;
const angka = (v: Prisma.Decimal | number | null): number | null => (v === null ? null : Number(v));

interface PengampuLengkap {
  info: PengampuNilaiInfo;
  id_user_guru: string | null;
  id_user_wali: string | null;
  untuk_agama: string | null;
}

/** Baris tersimpan yang diambil dengan FOR UPDATE untuk dibandingkan versinya. */
interface BarisTersimpan { id: string; id_siswa: string; kunci: string; versi: number }

/**
 * Modul `penilaian` (F5-02 MVP, sprint Putaran 3): grid sumatif per pengampu, nilai formatif per TP, periode input nilai.
 * Optimistic lock per sel (API_AND_DB_LOGIC.md §6.3): klien mengirim `versi` yang dipegangnya; baris dikunci FOR UPDATE, satu sel
 * usang = 409 seluruh PUT dengan `errors[]` per sel. `trg_naikkan_versi` menaikkan versi di database. Nilai 0-100 dijaga DTO dan
 * domain `nilai_angka`; periode input dijaga `fn_guard_periode_input` (BT423). Perubahan dicatat trigger audit (`35_audit.sql`).
 * Grid K13 di luar MVP: rombel K13 mendapat `jenis_kurikulum: 'K13'` dan kolom kosong.
 */
@Injectable()
export class PenilaianService {
  constructor(private readonly tenant: TenantPrisma) {}

  // ─── Sumatif ────────────────────────────────────────────────────────────────

  async gridSumatif(q: GridQueryDto, user: AuthUser): Promise<SumatifGrid> {
    const db = this.tenant.db;
    const pm = await this.pengampu(db, q.id_pengampu);
    this.bolehBaca(pm, user);
    if (pm.info.jenis_kurikulum !== 'MERDEKA') return { pengampu: pm.info, kolom: [], baris: [] };

    const kolom = await this.kolomSumatif(db, pm.info);
    const anggota = await this.anggota(db, pm);
    const nilai = await db.penilaianSumatif.findMany({
      where: { id_pengampu: pm.info.id, id_semester: pm.info.id_semester },
      select: { id_siswa: true, jenis_sumatif: true, id_tujuan_pembelajaran: true, nilai: true, versi: true },
      // TES lebih dulu: bila satu TP punya nilai TES dan NON_TES, sel menampilkan (dan menyimpan ke) baris TES.
      orderBy: [{ teknik: 'desc' }, { id: 'asc' }],
    });
    const sel = new Map<string, SelNilai>();
    for (const n of nilai) {
      const k = `${n.id_siswa}|${kunciSumatif(n.jenis_sumatif, n.id_tujuan_pembelajaran)}`;
      if (!sel.has(k)) sel.set(k, { nilai: angka(n.nilai), versi: n.versi });
    }
    const terkunci = await this.siswaTerkunci(db, pm.info);
    const kosong: SelNilai = { nilai: null, versi: null };
    return {
      pengampu: pm.info,
      kolom,
      baris: anggota.map((a) => ({
        ...a, terkunci: terkunci.has(a.id_siswa),
        sel: Object.fromEntries(kolom.map((c) => [c.kunci, sel.get(`${a.id_siswa}|${c.kunci}`) ?? kosong])),
      })),
    };
  }

  async simpanSumatif(q: GridQueryDto, dto: SimpanSumatifDto, user: AuthUser, aktor: Aktor) {
    const items = dto.items.map((i) => ({ ...i, kunci: kunciSumatif(i.jenis_sumatif, i.id_tujuan_pembelajaran) }));
    for (const i of items) {
      if (i.jenis_sumatif === 'SLM' && !i.id_tujuan_pembelajaran) {
        throw new BadRequestException([{ field: fieldSel(i.id_siswa, i.kunci), message: 'SLM wajib punya id_tujuan_pembelajaran' }]);
      }
      if (i.jenis_sumatif !== 'SLM' && i.id_tujuan_pembelajaran) {
        throw new BadRequestException([{ field: fieldSel(i.id_siswa, i.kunci), message: `${i.jenis_sumatif} tidak boleh punya TP` }]);
      }
    }
    this.tolakGanda(items);

    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      const pm = await this.pengampu(tx, q.id_pengampu);
      this.bolehTulis(pm, user);
      await pastikanSemesterBelumLampau(tx, pm.info.id_semester);
      await pasangAlasanOverridePeriode(tx, dto.alasan_override);
      if (pm.info.jenis_kurikulum !== 'MERDEKA') {
        throw new UnprocessableEntityException('Grid nilai K13 sedang dalam pengembangan; rombel ini memakai kurikulum K13');
      }
      const kolom = new Set((await this.kolomSumatif(tx, pm.info)).map((c) => c.kunci));
      const asing = items.find((i) => !kolom.has(i.kunci));
      if (asing) throw new UnprocessableEntityException(`TP ${asing.id_tujuan_pembelajaran} bukan TP mapel dan tingkat ini`);
      await this.periksaSiswa(tx, pm, items.map((i) => i.id_siswa));

      const tersimpan = await tx.$queryRaw<{ id: string; id_siswa: string; jenis_sumatif: string; id_tujuan_pembelajaran: string | null; versi: number }[]>`
        SELECT id, id_siswa, jenis_sumatif, id_tujuan_pembelajaran, versi FROM penilaian_sumatif
        WHERE id_pengampu = ${pm.info.id}::uuid AND id_semester = ${pm.info.id_semester}::uuid
          AND id_siswa = ANY(${[...new Set(items.map((i) => i.id_siswa))]}::uuid[])
        ORDER BY teknik DESC, id
        FOR UPDATE`;
      const lama = this.petakan(tersimpan.map((t) => ({ id: t.id, id_siswa: t.id_siswa, versi: t.versi, kunci: kunciSumatif(t.jenis_sumatif, t.id_tujuan_pembelajaran) })));
      const rencana = this.rencanakan(items, lama);

      const sel: SelTersimpan[] = [];
      if (rencana.ubah.length) {
        const isi = JSON.stringify(rencana.ubah.map((u) => ({ id: u.id, nilai: u.nilai })));
        const rows = await tx.$queryRaw<{ id_siswa: string; jenis_sumatif: string; id_tujuan_pembelajaran: string | null; nilai: Prisma.Decimal; versi: number }[]>`
          UPDATE penilaian_sumatif p SET nilai = x.nilai
          FROM jsonb_to_recordset(${isi}::jsonb) AS x(id uuid, nilai numeric)
          WHERE p.id = x.id
          RETURNING p.id_siswa, p.jenis_sumatif, p.id_tujuan_pembelajaran, p.nilai, p.versi`;
        sel.push(...rows.map((r) => ({ id_siswa: r.id_siswa, kunci: kunciSumatif(r.jenis_sumatif, r.id_tujuan_pembelajaran), nilai: angka(r.nilai), versi: r.versi })));
      }
      if (rencana.hapus.length) {
        await tx.$executeRaw`DELETE FROM penilaian_sumatif WHERE id = ANY(${rencana.hapus.map((h) => h.id)}::uuid[])`;
        sel.push(...rencana.hapus.map((h) => ({ id_siswa: h.id_siswa, kunci: h.kunci, nilai: null, versi: null })));
      }
      if (rencana.baru.length) {
        const isi = JSON.stringify(rencana.baru.map((b) => ({ id_siswa: b.id_siswa, jenis: b.jenis_sumatif, id_tp: b.id_tujuan_pembelajaran, nilai: b.nilai })));
        // id_lingkup_materi diisi trg_sumatif_isi_lm dari TP. ON CONFLICT DO NOTHING: sel yang diisi sesi lain di antara SELECT FOR
        // UPDATE dan INSERT tidak ikut kembali, lalu dihitung sebagai konflik di bawah.
        const rows = await tx.$queryRaw<{ id_siswa: string; jenis_sumatif: string; id_tujuan_pembelajaran: string | null; nilai: Prisma.Decimal; versi: number }[]>`
          INSERT INTO penilaian_sumatif (id_siswa, id_pengampu, id_semester, jenis_sumatif, id_tujuan_pembelajaran, teknik, nilai, tanggal_penilaian)
          SELECT x.id_siswa, ${pm.info.id}::uuid, ${pm.info.id_semester}::uuid, x.jenis, x.id_tp, 'TES', x.nilai, CURRENT_DATE
          FROM jsonb_to_recordset(${isi}::jsonb) AS x(id_siswa uuid, jenis varchar, id_tp uuid, nilai numeric)
          ON CONFLICT DO NOTHING
          RETURNING id_siswa, jenis_sumatif, id_tujuan_pembelajaran, nilai, versi`;
        const masuk = rows.map((r) => ({ id_siswa: r.id_siswa, kunci: kunciSumatif(r.jenis_sumatif, r.id_tujuan_pembelajaran), nilai: angka(r.nilai), versi: r.versi }));
        this.tolakBaruBentrok(rencana.baru, masuk);
        sel.push(...masuk);
      }
      return { disimpan: rencana.ubah.length + rencana.baru.length, dihapus: rencana.hapus.length, sel } satisfies SimpanNilaiHasil;
    });
    return ok(hasil, `${hasil.disimpan} nilai disimpan${hasil.dihapus ? `, ${hasil.dihapus} dihapus` : ''}`);
  }

  // ─── Formatif ───────────────────────────────────────────────────────────────

  async gridFormatif(q: FormatifQueryDto, user: AuthUser): Promise<FormatifGrid> {
    const db = this.tenant.db;
    const pm = await this.pengampu(db, q.id_pengampu);
    this.bolehBaca(pm, user);
    const tp = await this.daftarTp(db, pm.info);
    const idTp = q.id_tp ?? tp[0]?.id;
    if (!idTp) return { pengampu: pm.info, tujuan_pembelajaran: tp, id_tp: '', baris: [] };
    if (!tp.some((t) => t.id === idTp)) throw new UnprocessableEntityException('TP bukan TP mapel dan tingkat ini');

    const anggota = await this.anggota(db, pm);
    const nilai = await db.penilaianFormatif.findMany({
      where: { id_pengampu: pm.info.id, id_semester: pm.info.id_semester, id_tujuan_pembelajaran: idTp },
      select: { id_siswa: true, nilai: true, versi: true, teknik_penilaian: true },
      orderBy: [{ teknik_penilaian: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
    });
    const per = new Map<string, SelNilai & { teknik_penilaian: string | null }>();
    for (const n of nilai) if (!per.has(n.id_siswa)) per.set(n.id_siswa, { nilai: angka(n.nilai), versi: n.versi, teknik_penilaian: n.teknik_penilaian });
    const terkunci = await this.siswaTerkunci(db, pm.info);
    return {
      pengampu: pm.info, tujuan_pembelajaran: tp, id_tp: idTp,
      baris: anggota.map((a) => ({
        ...a, terkunci: terkunci.has(a.id_siswa), sel: per.get(a.id_siswa) ?? { nilai: null, versi: null, teknik_penilaian: null },
      })),
    };
  }

  async simpanFormatif(q: FormatifQueryDto, dto: SimpanFormatifDto, user: AuthUser, aktor: Aktor) {
    const idTp = q.id_tp;
    if (!idTp) throw new BadRequestException([{ field: 'id_tp', message: 'id_tp wajib untuk menyimpan nilai formatif' }]);
    const items = dto.items.map((i) => ({ ...i, kunci: idTp }));
    this.tolakGanda(items);

    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      const pm = await this.pengampu(tx, q.id_pengampu);
      this.bolehTulis(pm, user);
      await pastikanSemesterBelumLampau(tx, pm.info.id_semester);
      await pasangAlasanOverridePeriode(tx, dto.alasan_override);
      if (!(await this.daftarTp(tx, pm.info)).some((t) => t.id === idTp)) throw new UnprocessableEntityException('TP bukan TP mapel dan tingkat ini');
      await this.periksaSiswa(tx, pm, items.map((i) => i.id_siswa));

      const tersimpan = await tx.$queryRaw<{ id: string; id_siswa: string; versi: number }[]>`
        SELECT id, id_siswa, versi FROM penilaian_formatif
        WHERE id_pengampu = ${pm.info.id}::uuid AND id_semester = ${pm.info.id_semester}::uuid AND id_tujuan_pembelajaran = ${idTp}::uuid
          AND id_siswa = ANY(${[...new Set(items.map((i) => i.id_siswa))]}::uuid[])
        ORDER BY teknik_penilaian ASC NULLS LAST, id
        FOR UPDATE`;
      const lama = this.petakan(tersimpan.map((t) => ({ ...t, kunci: idTp })));
      const rencana = this.rencanakan(items, lama);

      const sel: SelTersimpan[] = [];
      if (rencana.ubah.length) {
        const isi = JSON.stringify(rencana.ubah.map((u) => ({
          id: u.id,
          nilai: u.nilai,
          ubah_teknik: u.teknik_penilaian !== undefined,
          teknik: u.teknik_penilaian?.trim() || null,
        })));
        try {
          const rows = await tx.$queryRaw<{ id_siswa: string; nilai: Prisma.Decimal; versi: number }[]>`
            UPDATE penilaian_formatif p
            SET nilai = x.nilai,
                teknik_penilaian = CASE WHEN x.ubah_teknik THEN x.teknik ELSE p.teknik_penilaian END
            FROM jsonb_to_recordset(${isi}::jsonb) AS x(id uuid, nilai numeric, ubah_teknik boolean, teknik varchar)
            WHERE p.id = x.id
            RETURNING p.id_siswa, p.nilai, p.versi`;
          sel.push(...rows.map((r) => ({ id_siswa: r.id_siswa, kunci: idTp, nilai: angka(r.nilai), versi: r.versi })));
        } catch (e) {
          const err = e as { code?: string; meta?: { code?: string } };
          if (err?.code === 'P2002' || (err?.code === 'P2010' && err.meta?.code === '23505')) {
            throw new ConflictException('Siswa sudah memiliki nilai dengan teknik penilaian tersebut pada TP ini');
          }
          throw e;
        }
      }
      if (rencana.hapus.length) {
        await tx.$executeRaw`DELETE FROM penilaian_formatif WHERE id = ANY(${rencana.hapus.map((h) => h.id)}::uuid[])`;
        sel.push(...rencana.hapus.map((h) => ({ id_siswa: h.id_siswa, kunci: idTp, nilai: null, versi: null })));
      }
      if (rencana.baru.length) {
        const isi = JSON.stringify(rencana.baru.map((b) => ({ id_siswa: b.id_siswa, nilai: b.nilai, teknik: b.teknik_penilaian?.trim() || null })));
        const rows = await tx.$queryRaw<{ id_siswa: string; nilai: Prisma.Decimal; versi: number }[]>`
          INSERT INTO penilaian_formatif (id_siswa, id_pengampu, id_tujuan_pembelajaran, id_semester, nilai, teknik_penilaian, tanggal_penilaian)
          SELECT x.id_siswa, ${pm.info.id}::uuid, ${idTp}::uuid, ${pm.info.id_semester}::uuid, x.nilai, x.teknik, CURRENT_DATE
          FROM jsonb_to_recordset(${isi}::jsonb) AS x(id_siswa uuid, nilai numeric, teknik varchar)
          ON CONFLICT DO NOTHING
          RETURNING id_siswa, nilai, versi`;
        const masuk = rows.map((r) => ({ id_siswa: r.id_siswa, kunci: idTp, nilai: angka(r.nilai), versi: r.versi }));
        this.tolakBaruBentrok(rencana.baru, masuk);
        sel.push(...masuk);
      }
      return { disimpan: rencana.ubah.length + rencana.baru.length, dihapus: rencana.hapus.length, sel } satisfies SimpanNilaiHasil;
    });
    return ok(hasil, `${hasil.disimpan} nilai disimpan${hasil.dihapus ? `, ${hasil.dihapus} dihapus` : ''}`);
  }

  // ─── Periode input ──────────────────────────────────────────────────────────

  async listPeriode(q: ListPeriodeInputQueryDto): Promise<PeriodeInputNilai[]> {
    const db = this.tenant.db;
    const idSemester = q.id_semester ?? (await this.semesterAktif(db));
    const rows = await db.periodeInputNilai.findMany({
      where: { id_semester: idSemester },
      include: { rombel: { select: { nama_rombel: true } } },
      orderBy: [{ jenis: 'asc' }, { mulai: 'asc' }],
    });
    const kini = Date.now();
    return rows.map((r) => ({
      id: r.id, id_semester: r.id_semester, id_rombel: r.id_rombel, nama_rombel: r.rombel?.nama_rombel ?? null,
      jenis: r.jenis as PeriodeInputNilai['jenis'], mulai: r.mulai.toISOString(), selesai: r.selesai.toISOString(),
      berlaku: r.mulai.getTime() <= kini && kini < r.selesai.getTime(), created_at: r.created_at.toISOString(),
    }));
  }

  async buatPeriode(dto: CreatePeriodeInputDto, aktor: Aktor) {
    const mulai = new Date(dto.mulai);
    const selesai = new Date(dto.selesai);
    if (selesai <= mulai) throw new BadRequestException([{ field: 'selesai', message: 'selesai harus setelah mulai' }]);
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const idSemester = dto.id_semester ?? (await this.semesterAktif(tx));
      if (!(await tx.semester.findUnique({ where: { id: idSemester }, select: { id: true } }))) throw new UnprocessableEntityException('Semester tidak ditemukan');
      await pastikanSemesterBelumLampau(tx, idSemester);
      if (dto.id_rombel) {
        const rombel = await tx.rombel.findUnique({ where: { id: dto.id_rombel }, select: { id_semester: true } });
        if (!rombel) throw new UnprocessableEntityException('Rombel tidak ditemukan');
        if (rombel.id_semester !== idSemester) throw new UnprocessableEntityException('Rombel bukan milik semester itu');
      }
      // Tumpang tindih ditolak EXCLUDE ex_periode_input_tumpang (23P01 -> 409 oleh filter galat).
      return tx.periodeInputNilai.create({
        data: { id_semester: idSemester, id_rombel: dto.id_rombel ?? null, jenis: dto.jenis, mulai, selesai, dibuat_oleh: aktor.id },
        include: { rombel: { select: { nama_rombel: true } } },
      });
    });
    const kini = Date.now();
    const hasil: PeriodeInputNilai = {
      id: row.id, id_semester: row.id_semester, id_rombel: row.id_rombel, nama_rombel: row.rombel?.nama_rombel ?? null,
      jenis: row.jenis as PeriodeInputNilai['jenis'], mulai: row.mulai.toISOString(), selesai: row.selesai.toISOString(),
      berlaku: row.mulai.getTime() <= kini && kini < row.selesai.getTime(), created_at: row.created_at.toISOString(),
    };
    return ok(hasil, 'Periode input nilai dibuat');
  }

  async hapusPeriode(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      const p = await tx.periodeInputNilai.findUnique({ where: { id }, select: { id: true, id_semester: true } });
      if (!p) throw new NotFoundException('Periode input tidak ditemukan');
      if (p.id_semester) await pastikanSemesterBelumLampau(tx, p.id_semester);
      await tx.periodeInputNilai.delete({ where: { id } });
    });
    return ok({ id }, 'Periode input nilai dihapus');
  }

  // ─── Bantuan ────────────────────────────────────────────────────────────────

  private async pengampu(db: Db, id: string): Promise<PengampuLengkap> {
    const pm = await db.pengampuMapel.findUnique({
      where: { id },
      include: {
        guru: { select: { id_user: true } },
        mata_pelajaran: { select: { nama_mapel: true, untuk_agama: true } },
        rombel: { select: { nama_rombel: true, id_kurikulum: true, kelas: { select: { tingkat: true } }, wali_kelas: { select: { id_user: true } } } },
      },
    });
    if (!pm) throw new NotFoundException('Pengampu tidak ditemukan');
    const kur = pm.rombel.id_kurikulum
      ? await this.tenant.yayasan.kurikulum.findUnique({ where: { id: pm.rombel.id_kurikulum }, select: { jenis_penilaian: true } })
      : null;
    const jenis = kur?.jenis_penilaian === 'MERDEKA' || kur?.jenis_penilaian === 'K13' ? (kur.jenis_penilaian as JenisKurikulum) : null;
    return {
      info: {
        id: pm.id, id_semester: pm.id_semester, id_rombel: pm.id_rombel, nama_rombel: pm.rombel.nama_rombel,
        id_mata_pelajaran: pm.id_mata_pelajaran, nama_mapel: pm.mata_pelajaran.nama_mapel, tingkat: pm.rombel.kelas.tingkat,
        jenis_kurikulum: jenis,
      },
      id_user_guru: pm.guru.id_user,
      id_user_wali: pm.rombel.wali_kelas?.id_user ?? null,
      untuk_agama: pm.mata_pelajaran.untuk_agama,
    };
  }

  /** Baca: guru pengampu, wali kelas rombel, atau pimpinan/admin. */
  private bolehBaca(pm: PengampuLengkap, user: AuthUser) {
    if (hasRole(user, [...ROLE_LIHAT_NILAI], this.tenant.jenjang)) return;
    if (pm.id_user_guru === user.sub || pm.id_user_wali === user.sub) return;
    throw new ForbiddenException('Anda bukan pengampu mapel ini');
  }

  /** Tulis: hanya guru pengampu sendiri (atau admin jenjang untuk koreksi). Wali kelas tidak mengisi nilai mapel guru lain. */
  private bolehTulis(pm: PengampuLengkap, user: AuthUser) {
    if (hasRole(user, [...ROLE_ADMIN_NILAI], this.tenant.jenjang)) return;
    if (pm.id_user_guru === user.sub) return;
    throw new ForbiddenException('Anda bukan pengampu mapel ini');
  }

  /** TP mapel untuk tingkat rombel (TP pusat + TP khusus rombel ini), urut LM lalu TP. Hanya TP yang punya LM (syarat SLM). */
  private async daftarTp(db: Db, info: PengampuNilaiInfo) {
    const rows = await db.tujuanPembelajaran.findMany({
      where: {
        id_mata_pelajaran: info.id_mata_pelajaran,
        id_lingkup_materi: { not: null },
        OR: [{ tingkat: info.tingkat }, { tingkat: null }],
        AND: [{ OR: [{ id_rombel: null }, { id_rombel: info.id_rombel }] }],
      },
      select: { id: true, kode_tp: true, deskripsi_tp: true, urutan: true, id_lingkup_materi: true, lingkup_materi: { select: { nama_lingkup_materi: true, urutan: true } } },
    });
    rows.sort((a, b) => (a.lingkup_materi?.urutan ?? 0) - (b.lingkup_materi?.urutan ?? 0) || a.urutan - b.urutan || a.kode_tp.localeCompare(b.kode_tp));
    return rows.map((r) => ({
      id: r.id, kode_tp: r.kode_tp, deskripsi_tp: r.deskripsi_tp, id_lingkup_materi: r.id_lingkup_materi,
      nama_lingkup_materi: r.lingkup_materi?.nama_lingkup_materi ?? null,
    }));
  }

  private async kolomSumatif(db: Db, info: PengampuNilaiInfo): Promise<KolomSumatif[]> {
    const tp = await this.daftarTp(db, info);
    return [
      ...tp.map((t) => ({
        kunci: kunciSumatif('SLM', t.id), jenis_sumatif: 'SLM' as JenisSumatif, id_tujuan_pembelajaran: t.id,
        id_lingkup_materi: t.id_lingkup_materi, kode: t.kode_tp, label: t.deskripsi_tp, nama_lingkup_materi: t.nama_lingkup_materi,
      })),
      { kunci: 'STS', jenis_sumatif: 'STS', id_tujuan_pembelajaran: null, id_lingkup_materi: null, kode: 'STS', label: 'Sumatif Tengah Semester', nama_lingkup_materi: null },
      { kunci: 'SAS', jenis_sumatif: 'SAS', id_tujuan_pembelajaran: null, id_lingkup_materi: null, kode: 'SAS', label: 'Sumatif Akhir Semester', nama_lingkup_materi: null },
    ];
  }

  /** Siswa AKTIF rombel, urut nomor urut. Mapel agama hanya untuk siswa seagama (sama dengan sp_hitung_rapor_rombel). */
  private async anggota(db: Db, pm: PengampuLengkap): Promise<Omit<BarisNilai<unknown>, 'terkunci' | 'sel'>[]> {
    const rows = await db.penempatanSiswa.findMany({
      where: { id_rombel: pm.info.id_rombel, status: 'AKTIF', ...(pm.untuk_agama ? { siswa: { agama: pm.untuk_agama } } : {}) },
      select: { id_siswa: true, nomor_urut: true, siswa: { select: { nis: true, nama_lengkap: true } } },
      orderBy: [{ nomor_urut: { sort: 'asc', nulls: 'last' } }, { siswa: { nama_lengkap: 'asc' } }],
    });
    return rows.map((r) => ({ id_siswa: r.id_siswa, nomor_urut: r.nomor_urut, nis: r.siswa.nis, nama_lengkap: r.siswa.nama_lengkap }));
  }

  /** Siswa yang rapor mapel ini (STS atau SAS) sudah dikunci di semester ini (GAP-26). */
  private async siswaTerkunci(db: Db, info: PengampuNilaiInfo): Promise<Set<string>> {
    const rows = await db.raporIntrakurikuler.findMany({
      where: { id_mata_pelajaran: info.id_mata_pelajaran, id_semester: info.id_semester, id_rombel: info.id_rombel, is_locked: true },
      select: { id_siswa: true },
    });
    return new Set(rows.map((r) => r.id_siswa));
  }

  /** Semua siswa harus anggota aktif (dan seagama untuk mapel agama); siswa dengan rapor terkunci ditolak 423. */
  private async periksaSiswa(db: Db, pm: PengampuLengkap, ids: string[]) {
    const anggota = new Set((await this.anggota(db, pm)).map((a) => a.id_siswa));
    const asing = new Set(ids.filter((id) => !anggota.has(id)));
    if (asing.size) throw new UnprocessableEntityException(`${asing.size} siswa bukan peserta mapel ini di ${pm.info.nama_rombel}`);
    const terkunci = await this.siswaTerkunci(db, pm.info);
    const kena = new Set(ids.filter((id) => terkunci.has(id)));
    if (kena.size) throw new HttpException(`Rapor ${kena.size} siswa sudah terkunci; nilainya tidak dapat diubah`, 423);
  }

  private tolakGanda(items: { id_siswa: string; kunci: string }[]) {
    const lihat = new Set<string>();
    for (const i of items) {
      const k = `${i.id_siswa}|${i.kunci}`;
      if (lihat.has(k)) throw new BadRequestException([{ field: fieldSel(i.id_siswa, i.kunci), message: 'Sel muncul lebih dari sekali' }]);
      lihat.add(k);
    }
  }

  /** Baris pertama per (siswa, kunci) menang; urutan sudah ditentukan ORDER BY kueri (sama dengan GET). */
  private petakan(rows: BarisTersimpan[]): Map<string, BarisTersimpan> {
    const peta = new Map<string, BarisTersimpan>();
    for (const r of rows) {
      const k = `${r.id_siswa}|${r.kunci}`;
      if (!peta.has(k)) peta.set(k, r);
    }
    return peta;
  }

  /**
   * Bandingkan versi klien dengan baris terkunci FOR UPDATE. Sel usang (versi beda, atau baris sudah dihapus/diisi orang lain) = 409
   * seluruh PUT, sebelum ada yang ditulis.
   */
  private rencanakan<T extends { id_siswa: string; kunci: string; nilai: number | null; versi: number | null }>(items: T[], lama: Map<string, BarisTersimpan>) {
    const ubah: (T & { id: string })[] = [];
    const hapus: (T & { id: string })[] = [];
    const baru: T[] = [];
    const konflik: ApiFieldError[] = [];
    for (const i of items) {
      const ada = lama.get(`${i.id_siswa}|${i.kunci}`);
      if (ada ? ada.versi !== i.versi : i.versi !== null) {
        konflik.push({ field: fieldSel(i.id_siswa, i.kunci), message: ada ? 'Nilai sudah diubah pengguna lain' : 'Nilai sudah dihapus pengguna lain' });
        continue;
      }
      if (ada && i.nilai === null) hapus.push({ ...i, id: ada.id });
      else if (ada) ubah.push({ ...i, id: ada.id });
      else if (i.nilai !== null) baru.push(i);
    }
    if (konflik.length) throw new ConflictException({ message: `${konflik.length} sel sudah diubah pengguna lain. Muat ulang lalu isi kembali.`, errors: konflik });
    return { ubah, hapus, baru };
  }

  private tolakBaruBentrok(baru: { id_siswa: string; kunci: string }[], masuk: { id_siswa: string; kunci: string }[]) {
    if (masuk.length === baru.length) return;
    const ada = new Set(masuk.map((m) => `${m.id_siswa}|${m.kunci}`));
    const errors = baru.filter((b) => !ada.has(`${b.id_siswa}|${b.kunci}`)).map((b) => ({ field: fieldSel(b.id_siswa, b.kunci), message: 'Nilai baru saja diisi pengguna lain' }));
    throw new ConflictException({ message: `${errors.length} sel baru saja diisi pengguna lain. Muat ulang lalu isi kembali.`, errors });
  }

  private async semesterAktif(db: Db): Promise<string> {
    const s = await db.semester.findFirst({ where: { is_active: true }, select: { id: true } });
    if (!s) throw new UnprocessableEntityException('Tidak ada semester aktif');
    return s.id;
  }
}
