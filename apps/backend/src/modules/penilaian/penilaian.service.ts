import {
  BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException, UnprocessableEntityException,
} from '@nestjs/common';
import {
  aspekUntukJenisK13, JENIS_K13_KETERAMPILAN_LIST, kunciK13,
  type ApiFieldError, type AspekK13, type BarisNilai, type FormatifGrid, type HapusKolomHasil, type JenisKurikulum, type JenisNilaiK13,
  type JenisSumatif, type K13BobotInfo, type K13Grid, type KolomK13, type KolomSumatif, type PengampuNilaiInfo, type PeriodeInputNilai,
  type SelNilai, type SelTersimpan, type SimpanNilaiHasil, type SumatifGrid,
} from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import { pasangAlasanOverridePeriode } from '../../common/periode-override';
import { pastikanSemesterBelumLampau } from '../../common/semester-lampau';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type {
  CreatePeriodeInputDto, FormatifQueryDto, GridQueryDto, HapusKolomK13Dto, HapusKolomSumatifDto, ListPeriodeInputQueryDto,
  SimpanFormatifDto, SimpanK13Dto, SimpanSumatifDto, UpdatePeriodeInputDto,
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
  fase: string | null;
  program_keahlian: string | null;
}

const LABEL_JENIS_K13: Record<JenisNilaiK13, { kode: string; nama: string }> = {
  HARIAN: { kode: 'PH', nama: 'Penilaian Harian' },
  PTS: { kode: 'PTS', nama: 'Penilaian Tengah Semester' },
  PAS: { kode: 'PAS', nama: 'Penilaian Akhir Semester' },
  PRAKTIK: { kode: 'PRK', nama: 'Praktik' },
  PRODUK: { kode: 'PRD', nama: 'Produk' },
  PROYEK: { kode: 'PRY', nama: 'Proyek' },
  PORTOFOLIO: { kode: 'PRT', nama: 'Portofolio' },
};

/**
 * Menyusun kolom K13 baku (PH1..min 3, PTS, PAS; Praktik, Produk, Proyek, Portofolio) plus urutan tambahan > minKolom yang tersimpan di DB
 * (AUD-08: mendukung urutan non-contiguous sehingga kolom tengah yang dihapus tidak muncul kembali).
 */
export function bangunKolomK13(tersimpan: readonly { aspek: string; jenis: string; urutan: number }[]): KolomK13[] {
  const tersimpanPer = new Map<string, Set<number>>();
  for (const r of tersimpan) {
    const k = `${r.aspek}|${r.jenis}`;
    let set = tersimpanPer.get(k);
    if (!set) {
      set = new Set<number>();
      tersimpanPer.set(k, set);
    }
    if (r.urutan >= 1 && r.urutan <= 20) set.add(r.urutan);
  }
  const buat = (aspek: AspekK13, jenis: JenisNilaiK13, minKolom: number): KolomK13[] => {
    const urutanSet = new Set<number>();
    for (let u = 1; u <= minKolom; u++) urutanSet.add(u);
    for (const u of tersimpanPer.get(`${aspek}|${jenis}`) ?? []) {
      if (u > minKolom) urutanSet.add(u);
    }
    const urutans = [...urutanSet].sort((a, b) => a - b);
    const meta = LABEL_JENIS_K13[jenis];
    return urutans.map((urutan) => {
      const tunggal = (jenis === 'PTS' || jenis === 'PAS') && urutan === 1;
      return {
        kunci: kunciK13(aspek, jenis, urutan),
        aspek,
        jenis,
        urutan,
        kode: tunggal ? meta.kode : `${meta.kode}${urutan}`,
        label: tunggal ? meta.nama : `${meta.nama} ${urutan}`,
      };
    });
  };
  return [
    ...buat('PENGETAHUAN', 'HARIAN', 3),
    ...buat('PENGETAHUAN', 'PTS', 1),
    ...buat('PENGETAHUAN', 'PAS', 1),
    ...JENIS_K13_KETERAMPILAN_LIST.flatMap((j) => buat('KETERAMPILAN', j, 1)),
  ];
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

    const [kolom, anggota, nilai, terkunci] = await Promise.all([
      this.kolomSumatif(db, pm.info),
      this.anggota(db, pm),
      db.penilaianSumatif.findMany({
        where: { id_pengampu: pm.info.id, id_semester: pm.info.id_semester },
        select: { id_siswa: true, jenis_sumatif: true, id_tujuan_pembelajaran: true, nilai: true, versi: true },
        // TES lebih dulu: bila satu TP punya nilai TES dan NON_TES, sel menampilkan (dan menyimpan ke) baris TES.
        orderBy: [{ teknik: 'desc' }, { id: 'asc' }],
      }),
      this.siswaTerkunci(db, pm.info),
    ]);
    const sel = new Map<string, SelNilai>();
    for (const n of nilai) {
      const k = `${n.id_siswa}|${kunciSumatif(n.jenis_sumatif, n.id_tujuan_pembelajaran)}`;
      if (!sel.has(k)) sel.set(k, { nilai: angka(n.nilai), versi: n.versi });
    }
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

  /**
   * Hapus seluruh nilai satu kolom sumatif Merdeka (TES & NON_TES) bagi siswa yang rapornya masih DRAFT dan belum terkunci (FITUR-03 / AUD-03).
   * Opsional: hapus TP khusus rombel bila 0 referensi tersisa (setelah verifikasi periode input HARIAN).
   */
  async hapusKolomSumatif(dto: HapusKolomSumatifDto, user: AuthUser, aktor: Aktor) {
    if (dto.jenis_sumatif === 'SLM' && !dto.id_tujuan_pembelajaran) {
      throw new BadRequestException([{ field: 'id_tujuan_pembelajaran', message: 'SLM wajib menyertakan id_tujuan_pembelajaran' }]);
    }
    if (dto.jenis_sumatif !== 'SLM' && (dto.id_tujuan_pembelajaran || dto.hapus_tp_rombel)) {
      throw new BadRequestException([{ field: 'id_tujuan_pembelajaran', message: `${dto.jenis_sumatif} tidak memiliki TP` }]);
    }

    const hasil = await this.tenant.transaksi(aktor, async (tx): Promise<HapusKolomHasil> => {
      const pm = await this.pengampu(tx, dto.id_pengampu);
      this.bolehTulis(pm, user);
      await pastikanSemesterBelumLampau(tx, pm.info.id_semester);
      await pasangAlasanOverridePeriode(tx, dto.alasan_override);
      if (pm.info.jenis_kurikulum !== 'MERDEKA') {
        throw new UnprocessableEntityException('Rombel ini memakai kurikulum K13; gunakan hapus kolom K13');
      }

      // Kunci baris penilaian_sumatif (keduanya: TES & NON_TES - AUD-03)
      const rows = dto.jenis_sumatif === 'SLM'
        ? await tx.$queryRaw<{ id: string; id_siswa: string }[]>`
            SELECT id, id_siswa FROM penilaian_sumatif
            WHERE id_pengampu = ${pm.info.id}::uuid AND id_semester = ${pm.info.id_semester}::uuid
              AND jenis_sumatif = 'SLM' AND id_tujuan_pembelajaran = ${dto.id_tujuan_pembelajaran!}::uuid
            ORDER BY id FOR UPDATE`
        : await tx.$queryRaw<{ id: string; id_siswa: string }[]>`
            SELECT id, id_siswa FROM penilaian_sumatif
            WHERE id_pengampu = ${pm.info.id}::uuid AND id_semester = ${pm.info.id_semester}::uuid
              AND jenis_sumatif = ${dto.jenis_sumatif}::varchar AND id_tujuan_pembelajaran IS NULL
            ORDER BY id FOR UPDATE`;

      const dilindungi = await this.siswaDilindungiHapus(tx, pm.info);
      const bolehHapus = rows.filter((r) => !dilindungi.has(r.id_siswa));
      const dilewati = rows.length - bolehHapus.length;
      if (rows.length > 0 && bolehHapus.length === 0) {
        throw new HttpException('Seluruh nilai pada kolom ini berada pada rapor yang sudah diajukan atau terkunci', 423);
      }

      if (bolehHapus.length > 0) {
        await tx.$executeRaw`DELETE FROM penilaian_sumatif WHERE id = ANY(${bolehHapus.map((r) => r.id)}::uuid[])`;
      }

      let tpDihapus: boolean | undefined;
      if (dto.hapus_tp_rombel && dto.id_tujuan_pembelajaran) {
        await this.periksaPeriodeInputLokal(tx, pm.info.id_semester, pm.info.id_rombel, 'HARIAN', user, dto.alasan_override);
        const [tp] = await tx.$queryRaw<{ id: string; id_rombel: string | null }[]>`
          SELECT id, id_rombel FROM tujuan_pembelajaran WHERE id = ${dto.id_tujuan_pembelajaran}::uuid FOR UPDATE`;
        if (!tp) throw new NotFoundException('Tujuan pembelajaran tidak ditemukan');
        if (tp.id_rombel !== pm.info.id_rombel) {
          throw new ForbiddenException('Hanya TP khusus milik rombel ini yang dapat dihapus bersama kolom');
        }
        const [refSumatif, refFormatif, refRapor] = [
          await tx.penilaianSumatif.count({ where: { id_tujuan_pembelajaran: tp.id } }),
          await tx.penilaianFormatif.count({ where: { id_tujuan_pembelajaran: tp.id } }),
          await tx.raporDetailMerdeka.count({ where: { OR: [{ id_tp_tertinggi: tp.id }, { id_tp_terendah: tp.id }] } }),
        ];
        if (refSumatif + refFormatif + refRapor > 0) {
          throw new ConflictException('TP khusus rombel masih dirujuk oleh nilai lain atau rapor; nilai kolom yang terbuka sudah dikosongkan');
        }
        await tx.tujuanPembelajaran.delete({ where: { id: tp.id } });
        tpDihapus = true;
      }

      return {
        terhapus: bolehHapus.length,
        dilewati_terkunci: dilewati,
        ...(tpDihapus !== undefined ? { tp_dihapus: tpDihapus } : {}),
      };
    });

    const pesan = `${hasil.terhapus} nilai dihapus${hasil.dilewati_terkunci ? `, ${hasil.dilewati_terkunci} siswa terkunci/diajukan dilewati` : ''}${hasil.tp_dihapus ? ', TP khusus rombel ikut dihapus' : ''}`;
    return ok(hasil, pesan);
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

    const [anggota, nilai, terkunci] = await Promise.all([
      this.anggota(db, pm),
      db.penilaianFormatif.findMany({
        where: { id_pengampu: pm.info.id, id_semester: pm.info.id_semester, id_tujuan_pembelajaran: idTp },
        select: { id_siswa: true, nilai: true, versi: true, teknik_penilaian: true },
        orderBy: [{ teknik_penilaian: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
      }),
      this.siswaTerkunci(db, pm.info),
    ]);
    const per = new Map<string, SelNilai & { teknik_penilaian: string | null }>();
    for (const n of nilai) if (!per.has(n.id_siswa)) per.set(n.id_siswa, { nilai: angka(n.nilai), versi: n.versi, teknik_penilaian: n.teknik_penilaian });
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

  // ─── K13 (Pengetahuan & Keterampilan) ───────────────────────────────────────

  async gridK13(q: GridQueryDto, user: AuthUser): Promise<K13Grid> {
    const db = this.tenant.db;
    const pm = await this.pengampu(db, q.id_pengampu);
    this.bolehBaca(pm, user);
    if (pm.info.jenis_kurikulum !== 'K13') return { pengampu: pm.info, bobot: null, kolom: [], baris: [] };

    const [anggota, nilai, terkunci, bobot] = await Promise.all([
      this.anggota(db, pm),
      db.penilaianK13.findMany({
        where: { id_pengampu: pm.info.id, id_semester: pm.info.id_semester },
        select: { id_siswa: true, aspek: true, jenis: true, urutan: true, nilai: true, versi: true },
        orderBy: [{ aspek: 'asc' }, { jenis: 'asc' }, { urutan: 'asc' }],
      }),
      this.siswaTerkunci(db, pm.info),
      this.bobotK13Aktif(db, pm),
    ]);
    const kolom = bangunKolomK13(nilai);
    const sel = new Map<string, SelNilai>();
    for (const n of nilai) {
      const k = `${n.id_siswa}|${kunciK13(n.aspek as AspekK13, n.jenis as JenisNilaiK13, n.urutan)}`;
      sel.set(k, { nilai: angka(n.nilai), versi: n.versi });
    }
    const kosong: SelNilai = { nilai: null, versi: null };
    return {
      pengampu: pm.info,
      bobot,
      kolom,
      baris: anggota.map((a) => ({
        ...a,
        terkunci: terkunci.has(a.id_siswa),
        sel: Object.fromEntries(kolom.map((c) => [c.kunci, sel.get(`${a.id_siswa}|${c.kunci}`) ?? kosong])),
      })),
    };
  }

  async simpanK13(q: GridQueryDto, dto: SimpanK13Dto, user: AuthUser, aktor: Aktor) {
    const items = dto.items.map((i) => ({ ...i, kunci: kunciK13(i.aspek, i.jenis, i.urutan) }));
    for (const i of items) {
      const sah = aspekUntukJenisK13(i.jenis);
      if (i.aspek !== sah) {
        throw new BadRequestException([{ field: fieldSel(i.id_siswa, i.kunci), message: `Jenis ${i.jenis} hanya berlaku untuk aspek ${sah}` }]);
      }
    }
    this.tolakGanda(items);

    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      const pm = await this.pengampu(tx, q.id_pengampu);
      this.bolehTulis(pm, user);
      await pastikanSemesterBelumLampau(tx, pm.info.id_semester);
      await pasangAlasanOverridePeriode(tx, dto.alasan_override);
      if (pm.info.jenis_kurikulum !== 'K13') {
        throw new UnprocessableEntityException('Rombel ini memakai Kurikulum Merdeka; gunakan grid nilai sumatif');
      }
      await this.periksaSiswa(tx, pm, items.map((i) => i.id_siswa));

      const tersimpan = await tx.$queryRaw<{ id: string; id_siswa: string; aspek: string; jenis: string; urutan: number; versi: number }[]>`
        SELECT id, id_siswa, aspek, jenis, urutan, versi FROM penilaian_k13
        WHERE id_pengampu = ${pm.info.id}::uuid AND id_semester = ${pm.info.id_semester}::uuid
          AND id_siswa = ANY(${[...new Set(items.map((i) => i.id_siswa))]}::uuid[])
        ORDER BY id
        FOR UPDATE`;
      const lama = this.petakan(tersimpan.map((t) => ({
        id: t.id, id_siswa: t.id_siswa, versi: t.versi, kunci: kunciK13(t.aspek as AspekK13, t.jenis as JenisNilaiK13, t.urutan),
      })));
      const rencana = this.rencanakan(items, lama);

      const sel: SelTersimpan[] = [];
      if (rencana.ubah.length) {
        const isi = JSON.stringify(rencana.ubah.map((u) => ({ id: u.id, nilai: u.nilai })));
        const rows = await tx.$queryRaw<{ id_siswa: string; aspek: string; jenis: string; urutan: number; nilai: Prisma.Decimal; versi: number }[]>`
          UPDATE penilaian_k13 p SET nilai = x.nilai
          FROM jsonb_to_recordset(${isi}::jsonb) AS x(id uuid, nilai numeric)
          WHERE p.id = x.id
          RETURNING p.id_siswa, p.aspek, p.jenis, p.urutan, p.nilai, p.versi`;
        sel.push(...rows.map((r) => ({
          id_siswa: r.id_siswa, kunci: kunciK13(r.aspek as AspekK13, r.jenis as JenisNilaiK13, r.urutan), nilai: angka(r.nilai), versi: r.versi,
        })));
      }
      if (rencana.hapus.length) {
        await tx.$executeRaw`DELETE FROM penilaian_k13 WHERE id = ANY(${rencana.hapus.map((h) => h.id)}::uuid[])`;
        sel.push(...rencana.hapus.map((h) => ({ id_siswa: h.id_siswa, kunci: h.kunci, nilai: null, versi: null })));
      }
      if (rencana.baru.length) {
        const isi = JSON.stringify(rencana.baru.map((b) => ({
          id_siswa: b.id_siswa, aspek: b.aspek, jenis: b.jenis, urutan: b.urutan, nilai: b.nilai,
        })));
        const rows = await tx.$queryRaw<{ id_siswa: string; aspek: string; jenis: string; urutan: number; nilai: Prisma.Decimal; versi: number }[]>`
          INSERT INTO penilaian_k13 (id_siswa, id_pengampu, id_semester, aspek, jenis, urutan, nilai)
          SELECT x.id_siswa, ${pm.info.id}::uuid, ${pm.info.id_semester}::uuid, x.aspek, x.jenis, x.urutan, x.nilai
          FROM jsonb_to_recordset(${isi}::jsonb) AS x(id_siswa uuid, aspek varchar, jenis varchar, urutan smallint, nilai numeric)
          ON CONFLICT DO NOTHING
          RETURNING id_siswa, aspek, jenis, urutan, nilai, versi`;
        const masuk = rows.map((r) => ({
          id_siswa: r.id_siswa, kunci: kunciK13(r.aspek as AspekK13, r.jenis as JenisNilaiK13, r.urutan), nilai: angka(r.nilai), versi: r.versi,
        }));
        this.tolakBaruBentrok(rencana.baru, masuk);
        sel.push(...masuk);
      }
      return { disimpan: rencana.ubah.length + rencana.baru.length, dihapus: rencana.hapus.length, sel } satisfies SimpanNilaiHasil;
    });
    return ok(hasil, `${hasil.disimpan} nilai K13 disimpan${hasil.dihapus ? `, ${hasil.dihapus} dihapus` : ''}`);
  }

  /** Hapus seluruh nilai satu kolom K13 bagi siswa yang rapornya masih DRAFT dan belum terkunci (FITUR-03 / AUD-03 / AUD-08). */
  async hapusKolomK13(dto: HapusKolomK13Dto, user: AuthUser, aktor: Aktor) {
    const sah = aspekUntukJenisK13(dto.jenis);
    if (dto.aspek !== sah) {
      throw new BadRequestException([{ field: 'aspek', message: `Jenis ${dto.jenis} hanya berlaku untuk aspek ${sah}` }]);
    }

    const hasil = await this.tenant.transaksi(aktor, async (tx): Promise<HapusKolomHasil> => {
      const pm = await this.pengampu(tx, dto.id_pengampu);
      this.bolehTulis(pm, user);
      await pastikanSemesterBelumLampau(tx, pm.info.id_semester);
      await pasangAlasanOverridePeriode(tx, dto.alasan_override);
      if (pm.info.jenis_kurikulum !== 'K13') {
        throw new UnprocessableEntityException('Rombel ini memakai Kurikulum Merdeka; gunakan hapus kolom sumatif');
      }

      const rows = await tx.$queryRaw<{ id: string; id_siswa: string }[]>`
        SELECT id, id_siswa FROM penilaian_k13
        WHERE id_pengampu = ${pm.info.id}::uuid AND id_semester = ${pm.info.id_semester}::uuid
          AND aspek = ${dto.aspek}::varchar AND jenis = ${dto.jenis}::varchar AND urutan = ${dto.urutan}::smallint
        ORDER BY id FOR UPDATE`;

      const dilindungi = await this.siswaDilindungiHapus(tx, pm.info);
      const bolehHapus = rows.filter((r) => !dilindungi.has(r.id_siswa));
      const dilewati = rows.length - bolehHapus.length;
      if (rows.length > 0 && bolehHapus.length === 0) {
        throw new HttpException('Seluruh nilai pada kolom ini berada pada rapor yang sudah diajukan atau terkunci', 423);
      }
      if (bolehHapus.length > 0) {
        await tx.$executeRaw`DELETE FROM penilaian_k13 WHERE id = ANY(${bolehHapus.map((r) => r.id)}::uuid[])`;
      }
      return { terhapus: bolehHapus.length, dilewati_terkunci: dilewati };
    });

    const pesan = `${hasil.terhapus} nilai K13 dihapus${hasil.dilewati_terkunci ? `, ${hasil.dilewati_terkunci} siswa terkunci/diajukan dilewati` : ''}`;
    return ok(hasil, pesan);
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

  /** Ubah periode input nilai (FITUR-02 / AUD-14). `id_semester` immutable; bedakan `id_rombel: null` vs `undefined`. */
  async ubahPeriode(id: string, dto: UpdatePeriodeInputDto, aktor: Aktor) {
    if (dto.id_rombel === undefined && dto.jenis === undefined && dto.mulai === undefined && dto.selesai === undefined) {
      throw new BadRequestException('Minimal satu kolom periode input harus dikirim');
    }
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.periodeInputNilai.findUnique({ where: { id } });
      if (!lama) throw new NotFoundException('Periode input tidak ditemukan');
      await pastikanSemesterBelumLampau(tx, lama.id_semester);

      const mulaiBaru = dto.mulai !== undefined ? new Date(dto.mulai) : lama.mulai;
      const selesaiBaru = dto.selesai !== undefined ? new Date(dto.selesai) : lama.selesai;
      if (selesaiBaru <= mulaiBaru) {
        throw new BadRequestException([{ field: 'selesai', message: 'selesai harus setelah mulai' }]);
      }

      if (dto.id_rombel !== undefined && dto.id_rombel !== null) {
        const rombel = await tx.rombel.findUnique({ where: { id: dto.id_rombel }, select: { id_semester: true } });
        if (!rombel) throw new UnprocessableEntityException('Rombel tidak ditemukan');
        if (rombel.id_semester !== lama.id_semester) {
          throw new UnprocessableEntityException('Rombel bukan milik semester periode ini');
        }
      }

      return tx.periodeInputNilai.update({
        where: { id },
        data: {
          ...(dto.id_rombel !== undefined ? { id_rombel: dto.id_rombel } : {}),
          ...(dto.jenis !== undefined ? { jenis: dto.jenis } : {}),
          ...(dto.mulai !== undefined ? { mulai: mulaiBaru } : {}),
          ...(dto.selesai !== undefined ? { selesai: selesaiBaru } : {}),
        },
        include: { rombel: { select: { nama_rombel: true } } },
      });
    });
    const kini = Date.now();
    const hasil: PeriodeInputNilai = {
      id: row.id, id_semester: row.id_semester, id_rombel: row.id_rombel, nama_rombel: row.rombel?.nama_rombel ?? null,
      jenis: row.jenis as PeriodeInputNilai['jenis'], mulai: row.mulai.toISOString(), selesai: row.selesai.toISOString(),
      berlaku: row.mulai.getTime() <= kini && kini < row.selesai.getTime(), created_at: row.created_at.toISOString(),
    };
    return ok(hasil, 'Periode input nilai diperbarui');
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
        rombel: {
          select: {
            nama_rombel: true,
            id_kurikulum: true,
            kelas: { select: { tingkat: true, fase: true, program_keahlian: true } },
            wali_kelas: { select: { id_user: true } },
          },
        },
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
      fase: pm.rombel.kelas.fase ?? null,
      program_keahlian: pm.rombel.kelas.program_keahlian ?? null,
    };
  }

  /** Konfigurasi bobot paling spesifik untuk pengampu & kelas ini (aturan sama dengan `fn_konfigurasi_bobot` di 20_rapor.sql). */
  private async bobotK13Aktif(db: Db, pm: PengampuLengkap): Promise<K13BobotInfo | null> {
    const [row] = await db.$queryRaw<{ kkm: Prisma.Decimal | null; bobot_tambahan: Prisma.JsonValue }[]>`
      SELECT b.kkm, b.bobot_tambahan
      FROM konfigurasi_bobot_nilai b
      WHERE (b.id_mata_pelajaran = ${pm.info.id_mata_pelajaran}::uuid OR b.id_mata_pelajaran IS NULL)
        AND (b.tingkat = ${pm.info.tingkat}::varchar OR b.tingkat IS NULL)
        AND (b.fase = ${pm.fase}::varchar OR b.fase IS NULL)
        AND (b.program_keahlian = ${pm.program_keahlian}::varchar OR b.program_keahlian IS NULL)
        AND (b.id_semester = ${pm.info.id_semester}::uuid OR b.id_semester IS NULL)
      ORDER BY (b.id_mata_pelajaran IS NOT NULL) DESC, (b.tingkat IS NOT NULL) DESC, (b.fase IS NOT NULL) DESC,
               (b.program_keahlian IS NOT NULL) DESC, (b.id_semester IS NOT NULL) DESC
      LIMIT 1`;
    if (!row) return null;
    const bt: Record<string, number> = {};
    if (row.bobot_tambahan && typeof row.bobot_tambahan === 'object' && !Array.isArray(row.bobot_tambahan)) {
      for (const [k, v] of Object.entries(row.bobot_tambahan)) {
        const n = Number(v);
        if (Number.isFinite(n)) bt[k] = n;
      }
    }
    return { kkm: row.kkm === null ? null : Number(row.kkm), bobot_tambahan: bt };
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
      select: { id: true, kode_tp: true, deskripsi_tp: true, urutan: true, id_rombel: true, id_lingkup_materi: true, lingkup_materi: { select: { nama_lingkup_materi: true, urutan: true } } },
    });
    rows.sort((a, b) => (a.lingkup_materi?.urutan ?? 0) - (b.lingkup_materi?.urutan ?? 0) || a.urutan - b.urutan || a.kode_tp.localeCompare(b.kode_tp));
    return rows.map((r) => ({
      id: r.id, kode_tp: r.kode_tp, deskripsi_tp: r.deskripsi_tp, id_lingkup_materi: r.id_lingkup_materi,
      id_rombel: r.id_rombel,
      nama_lingkup_materi: r.lingkup_materi?.nama_lingkup_materi ?? null,
    }));
  }

  private async kolomSumatif(db: Db, info: PengampuNilaiInfo): Promise<KolomSumatif[]> {
    const tp = await this.daftarTp(db, info);
    return [
      ...tp.map((t) => ({
        kunci: kunciSumatif('SLM', t.id), jenis_sumatif: 'SLM' as JenisSumatif, id_tujuan_pembelajaran: t.id,
        id_lingkup_materi: t.id_lingkup_materi, kode: t.kode_tp, label: t.deskripsi_tp, nama_lingkup_materi: t.nama_lingkup_materi,
        id_rombel_tp: t.id_rombel,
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

  /** Siswa yang dilindungi dari hapus kolom: rapor intrakurikuler `is_locked = true` ATAU `rapor_catatan.status_rapor <> 'DRAFT'` (AUD-03). */
  private async siswaDilindungiHapus(tx: Db, info: PengampuNilaiInfo): Promise<Set<string>> {
    const terkunci = await tx.$queryRaw<{ id_siswa: string }[]>`
      SELECT id_siswa FROM rapor_intrakurikuler
      WHERE id_mata_pelajaran = ${info.id_mata_pelajaran}::uuid
        AND id_semester = ${info.id_semester}::uuid
        AND id_rombel = ${info.id_rombel}::uuid
        AND is_locked = true
      FOR UPDATE`;
    const diajukan = await tx.$queryRaw<{ id_siswa: string }[]>`
      SELECT id_siswa FROM rapor_catatan
      WHERE id_semester = ${info.id_semester}::uuid
        AND id_rombel = ${info.id_rombel}::uuid
        AND status_rapor <> 'DRAFT'
      FOR UPDATE`;
    return new Set([...terkunci.map((r) => r.id_siswa), ...diajukan.map((r) => r.id_siswa)]);
  }

  /** Guard periode input di sisi service untuk aksi non-trigger seperti `hapus_tp_rombel` saat 0 nilai terhapus (AUD-03). */
  private async periksaPeriodeInputLokal(
    tx: Db, idSemester: string, idRombel: string, jenis: string, user: AuthUser, alasanOverride?: string,
  ): Promise<void> {
    const daftar = await tx.periodeInputNilai.findMany({
      where: { id_semester: idSemester, jenis, OR: [{ id_rombel: null }, { id_rombel: idRombel }] },
      select: { mulai: true, selesai: true },
    });
    if (daftar.length === 0) return;
    const kini = Date.now();
    if (daftar.some((p) => p.mulai.getTime() <= kini && kini < p.selesai.getTime())) return;
    if (!hasRole(user, [...ROLE_ADMIN_NILAI], this.tenant.jenjang)) {
      throw new HttpException(`Periode input nilai ${jenis} sudah ditutup atau belum dibuka`, 423);
    }
    const alasan = (alasanOverride ?? '').trim();
    if (alasan.length < 3 || alasan.length > 500) {
      throw new UnprocessableEntityException(`Periode input ${jenis} sudah ditutup atau belum dibuka; admin wajib menyertakan alasan koreksi (3-500 karakter)`);
    }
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
