import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  adalahSmk, JENIS_K13_KETERAMPILAN_LIST, JENIS_K13_LIST, JENIS_K13_PENGETAHUAN_LIST, TINGKAT_JENJANG,
  type Fase, type KonfigurasiBobotNilai, type MetodeNilaiAkhir, type SumberDeskripsi,
} from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { pastikanSemesterBelumLampau } from '../../common/semester-lampau';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { SimpanBobotNilaiDto } from './bobot-nilai.dto';

const BOBOT_K13_BAWAAN: Record<string, number> = {
  HARIAN: 2, PTS: 1, PAS: 1, PRAKTIK: 1, PRODUK: 1, PROYEK: 1, PORTOFOLIO: 1,
};

const bentrokUnik = (e: unknown): boolean => {
  const x = e as { code?: string; meta?: { code?: string } };
  return x?.code === 'P2002' || (x?.code === 'P2010' && x.meta?.code === '23505');
};

type BarisBobot = Prisma.KonfigurasiBobotNilaiGetPayload<{
  include: {
    mata_pelajaran: { select: { kode_mapel: true; nama_mapel: true } };
    semester: { select: { nama: true; semester_ke: true; tahun_ajaran: { select: { kode: true } } } };
  };
}>;

const normalisasiBobotTambahan = (raw: Prisma.JsonValue): Record<string, number> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const hasil: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const n = Number(v);
    if (Number.isFinite(n)) hasil[k] = n;
  }
  return hasil;
};

const keDto = (b: BarisBobot): KonfigurasiBobotNilai => ({
  id: b.id,
  id_mata_pelajaran: b.id_mata_pelajaran,
  kode_mapel: b.mata_pelajaran?.kode_mapel ?? null,
  nama_mapel: b.mata_pelajaran?.nama_mapel ?? null,
  id_semester: b.id_semester,
  nama_semester: b.semester ? `${b.semester.tahun_ajaran.kode} · ${b.semester.nama}` : null,
  tingkat: b.tingkat,
  fase: (b.fase as Fase | null) ?? null,
  program_keahlian: b.program_keahlian,
  bobot_sumatif_lm: Number(b.bobot_sumatif_lm),
  bobot_sumatif_akhir: Number(b.bobot_sumatif_akhir),
  kkm: b.kkm === null ? null : Number(b.kkm),
  bobot_tambahan: normalisasiBobotTambahan(b.bobot_tambahan),
  metode_nilai_akhir: b.metode_nilai_akhir as MetodeNilaiAkhir,
  sumber_deskripsi: b.sumber_deskripsi as SumberDeskripsi,
  pembulatan: b.pembulatan,
  updated_at: b.updated_at.toISOString(),
});

const adalahDefaultJenjang = (b: {
  id_mata_pelajaran: string | null;
  id_semester: string | null;
  tingkat: string | null;
  fase: string | null;
  program_keahlian: string | null;
}): boolean =>
  b.id_mata_pelajaran === null && b.id_semester === null && b.tingkat === null && b.fase === null && b.program_keahlian === null;

/** Memvalidasi dan menormalkan `bobot_tambahan` K13. */
export function periksaBobotTambahan(raw: Record<string, number> | undefined): Record<string, number> {
  if (raw === undefined) return { ...BOBOT_K13_BAWAAN };
  const sah = new Set<string>(JENIS_K13_LIST);
  const hasil: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const kunci = k.trim().toUpperCase();
    if (!sah.has(kunci)) {
      throw new BadRequestException([{ field: `bobot_tambahan.${k}`, message: `Jenis nilai K13 "${k}" tidak dikenal` }]);
    }
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      throw new BadRequestException([{ field: `bobot_tambahan.${kunci}`, message: 'Bobot harus angka 0 sampai 100' }]);
    }
    hasil[kunci] = Math.round(n * 100) / 100;
  }
  const adaPengetahuan = JENIS_K13_PENGETAHUAN_LIST.some((k) => k in hasil);
  if (adaPengetahuan && JENIS_K13_PENGETAHUAN_LIST.every((k) => (hasil[k] ?? 0) <= 0)) {
    throw new UnprocessableEntityException('Minimal satu bobot Pengetahuan (HARIAN, PTS, atau PAS) harus lebih besar dari 0');
  }
  const adaKeterampilan = JENIS_K13_KETERAMPILAN_LIST.some((k) => k in hasil);
  if (adaKeterampilan && JENIS_K13_KETERAMPILAN_LIST.every((k) => (hasil[k] ?? 0) <= 0)) {
    throw new UnprocessableEntityException('Minimal satu bobot Keterampilan (PRAKTIK, PRODUK, PROYEK, atau PORTOFOLIO) harus lebih besar dari 0');
  }
  return hasil;
}

const INCLUDE_RELASI = {
  mata_pelajaran: { select: { kode_mapel: true, nama_mapel: true } },
  semester: { select: { nama: true, semester_ke: true, tahun_ajaran: { select: { kode: true } } } },
} as const;

/**
 * Pengelolaan `konfigurasi_bobot_nilai` (ADM-17, `GET/PUT /bobot-nilai`, `DELETE /bobot-nilai/:id`).
 * Dipakai `fn_konfigurasi_bobot` (20_rapor.sql) untuk menentukan rumus nilai akhir Merdeka (`RATA_LM_SAS` / `BOBOT_LM_SAS`),
 * KKM, serta bobot jenis nilai K13 (`bobot_tambahan`). Konfigurasi paling spesifik menang.
 */
@Injectable()
export class BobotNilaiService {
  constructor(private readonly tenant: TenantPrisma) {}

  async list() {
    const rows = await this.tenant.db.konfigurasiBobotNilai.findMany({ include: INCLUDE_RELASI });
    const items = rows.map(keDto).sort((a, b) => {
      const da = adalahDefaultJenjang(a) ? 0 : 1;
      const db = adalahDefaultJenjang(b) ? 0 : 1;
      if (da !== db) return da - db;
      return (a.nama_mapel ?? '').localeCompare(b.nama_mapel ?? '')
        || (Number(a.tingkat ?? 0) - Number(b.tingkat ?? 0))
        || (a.fase ?? '').localeCompare(b.fase ?? '')
        || (a.program_keahlian ?? '').localeCompare(b.program_keahlian ?? '');
    });
    return ok(items);
  }

  async simpan(dto: SimpanBobotNilaiDto, aktor: Aktor) {
    if (dto.bobot_sumatif_lm + dto.bobot_sumatif_akhir <= 0) {
      throw new UnprocessableEntityException('Jumlah bobot Sumatif LM dan Sumatif Akhir harus lebih besar dari 0');
    }
    const jenjang = this.tenant.jenjang;
    const tingkat = dto.tingkat?.trim() || null;
    if (tingkat !== null && !TINGKAT_JENJANG[jenjang].includes(tingkat)) {
      throw new UnprocessableEntityException(`Tingkat ${tingkat} tidak berlaku untuk ${jenjang} (${TINGKAT_JENJANG[jenjang].join(', ')})`);
    }
    const program = dto.program_keahlian?.trim().toUpperCase() || null;
    if (program !== null && !adalahSmk(jenjang)) {
      throw new UnprocessableEntityException('program_keahlian hanya berlaku untuk unit SMK');
    }
    const bobotTambahan = periksaBobotTambahan(dto.bobot_tambahan);
    const idMapel = dto.id_mata_pelajaran ?? null;
    const idSemester = dto.id_semester ?? null;
    const fase = dto.fase ?? null;

    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        if (idMapel) {
          const m = await tx.mataPelajaran.findUnique({ where: { id: idMapel }, select: { id: true } });
          if (!m) throw new UnprocessableEntityException('Mata pelajaran tidak ditemukan');
        }
        if (idSemester) {
          const s = await tx.semester.findUnique({ where: { id: idSemester }, select: { id: true } });
          if (!s) throw new UnprocessableEntityException('Semester tidak ditemukan');
          await pastikanSemesterBelumLampau(tx, idSemester);
        }
        const data = {
          id_mata_pelajaran: idMapel,
          id_semester: idSemester,
          tingkat,
          fase,
          program_keahlian: program,
          bobot_sumatif_lm: dto.bobot_sumatif_lm,
          bobot_sumatif_akhir: dto.bobot_sumatif_akhir,
          kkm: dto.kkm ?? null,
          bobot_tambahan: bobotTambahan,
          metode_nilai_akhir: dto.metode_nilai_akhir,
          sumber_deskripsi: dto.sumber_deskripsi,
          pembulatan: dto.pembulatan ?? 0,
        };
        if (dto.id) {
          const lama = await tx.konfigurasiBobotNilai.findUnique({ where: { id: dto.id }, select: { id: true, id_semester: true } });
          if (!lama) throw new NotFoundException('Konfigurasi bobot nilai tidak ditemukan');
          if (lama.id_semester) await pastikanSemesterBelumLampau(tx, lama.id_semester);
          return tx.konfigurasiBobotNilai.update({ where: { id: dto.id }, data, include: INCLUDE_RELASI });
        }
        return tx.konfigurasiBobotNilai.create({ data, include: INCLUDE_RELASI });
      });
      return ok(keDto(row), dto.id ? 'Konfigurasi bobot nilai diperbarui' : 'Konfigurasi bobot nilai ditambahkan');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('Konfigurasi bobot nilai untuk cakupan yang sama sudah ada');
      throw e;
    }
  }

  async hapus(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      const row = await tx.konfigurasiBobotNilai.findUnique({
        where: { id },
        select: { id: true, id_mata_pelajaran: true, id_semester: true, tingkat: true, fase: true, program_keahlian: true },
      });
      if (!row) throw new NotFoundException('Konfigurasi bobot nilai tidak ditemukan');
      if (adalahDefaultJenjang(row)) {
        throw new ConflictException('Konfigurasi default jenjang tidak dapat dihapus agar perhitungan rapor tetap berjalan; ubah nilainya saja');
      }
      if (row.id_semester) await pastikanSemesterBelumLampau(tx, row.id_semester);
      await tx.konfigurasiBobotNilai.delete({ where: { id } });
    });
    return ok({ id }, 'Konfigurasi bobot nilai dihapus');
  }
}
