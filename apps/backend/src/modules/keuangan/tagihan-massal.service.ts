import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { GenerateTagihanHasil, JenisTagihan, PeriodeUjianTerdampak, PratinjauGenerateTagihan } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreateJenisTagihanDto, DaftarJenisTagihanQueryDto, GenerateTagihanDto, UpdateJenisTagihanDto } from './keuangan.dto';

type Tx = Prisma.TransactionClient;
type BarisJenis = Prisma.JenisTagihanGetPayload<object>;

const tanggal = (d: Date): string => d.toISOString().slice(0, 10);

const keJenis = (j: BarisJenis): JenisTagihan => ({
  id: j.id,
  kode: j.kode,
  nama: j.nama,
  kategori: j.kategori,
  nominal_default: Number(j.nominal_default),
  is_recurring: j.is_recurring,
  frekuensi: j.frekuensi,
  is_active: j.is_active,
  created_at: j.created_at.toISOString(),
  updated_at: j.updated_at.toISOString(),
});

/** `YYYY-MM-DD` menjadi Date UTC, atau null bila bukan tanggal kalender yang sah (mis. 2026-02-30). */
export function tanggalSah(s: string): Date | null {
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || tanggal(d) !== s ? null : d;
}

/** `YYYY-MM` beririsan dengan rentang semester [mulai, selesai] (keduanya tanggal). */
export function bulanDalamSemester(bulan: string, mulai: Date, selesai: Date): boolean {
  const [y, m] = bulan.split('-').map(Number) as [number, number];
  const awal = new Date(Date.UTC(y, m - 1, 1));
  const akhir = new Date(Date.UTC(y, m, 0));
  return awal <= selesai && akhir >= mulai;
}

/**
 * Jenis tagihan (KSR-04) dan generate tagihan massal (KSR-05), F4-02. Penulisan `tagihan_spp` hanya lewat `sp_generate_tagihan`
 * (SECURITY DEFINER, idempoten lewat `ux_tagihan_periode`, memeriksa aktor BENDAHARA/AJ); `siakad_app` tidak punya hak tulis tabel
 * itu. Trigger `trg_tagihan_evaluasi_kartu` mengevaluasi kartu ujian, jadi service tidak menyentuh `hak_akses_kartu_ujian`.
 */
@Injectable()
export class TagihanMassalService {
  constructor(private readonly tenant: TenantPrisma) {}

  // ─── Jenis tagihan ───────────────────────────────────────────────────────────────────────────────────────────────

  async daftarJenis(q: DaftarJenisTagihanQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.JenisTagihanWhereInput = {
      ...(q.aktif !== undefined && { is_active: q.aktif }),
      ...(q.q && { OR: [{ kode: { contains: q.q, mode: 'insensitive' } }, { nama: { contains: q.q, mode: 'insensitive' } }] }),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.jenisTagihan.findMany({ where, orderBy: [{ is_active: 'desc' }, { kode: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.jenisTagihan.count({ where }),
    ]);
    return paged(rows.map(keJenis), page, limit, total);
  }

  async buatJenis(dto: CreateJenisTagihanDto, aktor: Aktor) {
    const frekuensi = frekuensiSah(dto.is_recurring, dto.frekuensi);
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      await kodeBebas(tx, dto.kode);
      return tx.jenisTagihan.create({
        data: {
          kode: dto.kode, nama: dto.nama, kategori: dto.kategori, nominal_default: dto.nominal_default,
          is_recurring: dto.is_recurring, frekuensi, is_active: dto.is_active ?? true,
        },
      });
    });
    return ok(keJenis(row), 'Jenis tagihan dibuat');
  }

  /** Mengubah `nominal_default` tidak mengubah tagihan yang sudah dibuat (nominal disalin saat generate). */
  async ubahJenis(id: string, dto: UpdateJenisTagihanDto, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.jenisTagihan.findUnique({ where: { id } });
      if (!lama) throw new NotFoundException('Jenis tagihan tidak ditemukan');
      if (dto.kode && dto.kode !== lama.kode) await kodeBebas(tx, dto.kode, id);
      const berulang = dto.is_recurring ?? lama.is_recurring;
      const frekuensi = frekuensiSah(berulang, dto.frekuensi === undefined ? lama.frekuensi : dto.frekuensi);
      return tx.jenisTagihan.update({
        where: { id },
        data: {
          kode: dto.kode, nama: dto.nama, kategori: dto.kategori, nominal_default: dto.nominal_default,
          is_recurring: dto.is_recurring, frekuensi, is_active: dto.is_active,
        },
      });
    });
    return ok(keJenis(row), 'Jenis tagihan diperbarui');
  }

  // ─── Generate tagihan ────────────────────────────────────────────────────────────────────────────────────────────

  /** Ringkasan sebelum generate (KSR-05): jumlah sasaran, yang sudah punya tagihan sama, dan periode ujian yang terdampak. */
  async pratinjau(dto: GenerateTagihanDto) {
    const db = this.tenant.db;
    const { jenis, bulan, jatuhTempo } = await this.periksa(db, dto);
    const [hitung] = await db.$queryRaw<{ sasaran: number; sudah_ada: number }[]>`
      WITH sasaran AS (
        SELECT DISTINCT s.id AS id_siswa
        FROM siswa s
        JOIN penempatan_siswa ps ON ps.id_siswa = s.id AND ps.status = 'AKTIF'
        JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = ${dto.id_semester}::uuid
        WHERE s.status_siswa = 'AKTIF' AND s.deleted_at IS NULL
          AND (${dto.id_rombel ?? null}::uuid IS NULL OR r.id = ${dto.id_rombel ?? null}::uuid)
      )
      SELECT (SELECT count(*) FROM sasaran)::int AS sasaran,
             (SELECT count(*) FROM sasaran x WHERE EXISTS (
                SELECT 1 FROM tagihan_spp t
                WHERE t.id_siswa = x.id_siswa AND t.id_jenis_tagihan = ${jenis.id}::uuid AND t.id_semester = ${dto.id_semester}::uuid
                  AND t.bulan IS NOT DISTINCT FROM ${bulan}::varchar AND t.status_tagihan <> 'BATAL'))::int AS sudah_ada`;
    const sasaran = hitung?.sasaran ?? 0;
    const sudahAda = hitung?.sudah_ada ?? 0;
    const data: PratinjauGenerateTagihan = {
      jenis_tagihan: jenis.nama,
      kategori: jenis.kategori,
      nominal: Number(jenis.nominal_default),
      sasaran,
      sudah_ada: sudahAda,
      akan_dibuat: sasaran - sudahAda,
      periode_ujian_terdampak: await this.periodeTerdampak(db, jenis.kategori, dto.id_semester, jatuhTempo),
    };
    return ok(data);
  }

  async generate(dto: GenerateTagihanDto, aktor: Aktor) {
    const db = this.tenant.db;
    const { jenis, bulan, jatuhTempo } = await this.periksa(db, dto);
    const [hasil] = await this.tenant.transaksi(aktor, (tx) => tx.$queryRaw<{ dibuat: number; dilewati: number }[]>`
      SELECT * FROM sp_generate_tagihan(${jenis.id}::uuid, ${dto.id_semester}::uuid, ${bulan}::varchar, ${dto.tgl_jatuh_tempo}::date,
                                        ${dto.id_rombel ?? null}::uuid)`, { timeout: 60_000 });
    const data: GenerateTagihanHasil = {
      dibuat: hasil?.dibuat ?? 0,
      dilewati: hasil?.dilewati ?? 0,
      periode_ujian_terdampak: await this.periodeTerdampak(db, jenis.kategori, dto.id_semester, jatuhTempo),
    };
    const pesan = data.dibuat === 0 && data.dilewati > 0
      ? `Tidak ada tagihan baru: ${data.dilewati} siswa sudah punya tagihan ini`
      : `${data.dibuat} tagihan dibuat, ${data.dilewati} dilewati (sudah ada)`;
    return ok(data, pesan);
  }

  /**
   * Aturan yang tidak diperiksa `sp_generate_tagihan`: jenis harus aktif; `bulan` wajib untuk jenis `BULANAN` dan tidak boleh untuk
   * jenis lain (supaya idempotensi per bulan tidak tercampur); bulan harus di dalam semester; jatuh tempo tanggal yang sah.
   */
  private async periksa(db: Tx, dto: GenerateTagihanDto) {
    const jatuhTempo = tanggalSah(dto.tgl_jatuh_tempo);
    if (!jatuhTempo) throw new UnprocessableEntityException([{ field: 'tgl_jatuh_tempo', message: 'Tanggal jatuh tempo tidak ada di kalender' }]);
    const jenis = await db.jenisTagihan.findUnique({ where: { id: dto.id_jenis_tagihan } });
    if (!jenis) throw new NotFoundException('Jenis tagihan tidak ditemukan');
    if (!jenis.is_active) throw new UnprocessableEntityException('Jenis tagihan sudah dinonaktifkan');
    const semester = await db.semester.findUnique({ where: { id: dto.id_semester }, select: { tgl_mulai: true, tgl_selesai: true } });
    if (!semester) throw new NotFoundException('Semester tidak ditemukan');
    const bulanan = jenis.is_recurring && jenis.frekuensi === 'BULANAN';
    const bulan = dto.bulan ?? null;
    if (bulanan && !bulan) throw new UnprocessableEntityException([{ field: 'bulan', message: `Bulan wajib diisi untuk ${jenis.nama}` }]);
    if (!bulanan && bulan) {
      throw new UnprocessableEntityException([{ field: 'bulan', message: `${jenis.nama} bukan tagihan bulanan: kosongkan bulan` }]);
    }
    if (bulan && !bulanDalamSemester(bulan, semester.tgl_mulai, semester.tgl_selesai)) {
      throw new UnprocessableEntityException([{ field: 'bulan', message: 'Bulan berada di luar rentang semester yang dipilih' }]);
    }
    return { jenis, bulan, jatuhTempo };
  }

  /** Hanya kategori SPP yang memengaruhi kartu: tunggakan dihitung bila jatuh tempo <= tanggal mulai ujian (`fn_tunggakan_spp`). */
  private async periodeTerdampak(db: Tx, kategori: string, idSemester: string, jatuhTempo: Date): Promise<PeriodeUjianTerdampak | null> {
    if (kategori !== 'SPP') return null;
    const p = await db.periodeUjian.findFirst({
      where: { id_semester: idSemester, is_active: true, tgl_mulai: { gte: jatuhTempo }, tgl_selesai: { gte: new Date(tanggal(new Date())) } },
      orderBy: { tgl_mulai: 'asc' },
      select: { jenis_ujian: true, tgl_mulai: true, tgl_selesai: true },
    });
    return p ? { jenis_ujian: p.jenis_ujian, tgl_mulai: tanggal(p.tgl_mulai), tgl_selesai: tanggal(p.tgl_selesai) } : null;
  }
}

/** Frekuensi wajib untuk jenis berulang dan NULL untuk yang tidak berulang. */
function frekuensiSah(berulang: boolean, frekuensi: string | null | undefined): string | null {
  if (!berulang) return null;
  if (!frekuensi) throw new UnprocessableEntityException([{ field: 'frekuensi', message: 'Frekuensi wajib diisi untuk tagihan berulang' }]);
  return frekuensi;
}

async function kodeBebas(tx: Tx, kode: string, kecuali?: string) {
  const ada = await tx.jenisTagihan.findFirst({ where: { kode, ...(kecuali && { id: { not: kecuali } }) }, select: { id: true } });
  if (ada) throw new ConflictException(`Kode ${kode} sudah dipakai jenis tagihan lain`);
}
