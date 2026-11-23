import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { adalahSmk, TINGKAT_JENJANG, type IntervalPredikat, type KurikulumBerlaku, type PilihanKurikulum } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type {
  CreateKurikulumBerlakuDto, ItemIntervalPredikatDto, ListIntervalPredikatQueryDto, ListKurikulumBerlakuQueryDto, ReplaceIntervalPredikatDto,
  UpdateKurikulumBerlakuDto,
} from './penyiapan.dto';

type BarisBerlaku = Prisma.KurikulumBerlakuGetPayload<object>;
type BarisInterval = Prisma.IntervalPredikatGetPayload<object>;

const keBerlaku = (b: BarisBerlaku, k: { kode: string; nama: string } | undefined): KurikulumBerlaku => ({
  id: b.id, id_tahun_ajaran: b.id_tahun_ajaran, tingkat: b.tingkat, program_keahlian: b.program_keahlian, id_kurikulum: b.id_kurikulum,
  kode_kurikulum: k?.kode ?? null, nama_kurikulum: k?.nama ?? null,
});

const keInterval = (i: BarisInterval): IntervalPredikat => ({
  id: i.id, id_semester: i.id_semester, predikat: i.predikat, nilai_min: Number(i.nilai_min), nilai_maks: Number(i.nilai_maks), keterangan: i.keterangan,
});

/** Pelanggaran unik: P2002 dari model, atau 23505 dari raw SQL (P2010). Modul fitur tidak boleh mengimpor modul lain (LP-06). */
const bentrokUnik = (e: unknown): boolean => {
  const x = e as { code?: string; meta?: { code?: string } };
  return x?.code === 'P2002' || (x?.code === 'P2010' && x.meta?.code === '23505');
};

/** Nilai disimpan dua desimal, jadi dibandingkan dalam sen supaya 89,99 dan 90 tidak terkena galat pembulatan. */
const sen = (n: number) => Math.round(n * 100);

/**
 * Rentang harus utuh dari 0 sampai 100 tanpa celah dan tanpa tumpang tindih. Celah membuat nilai tertentu tidak punya predikat di
 * rapor; tumpang tindih dijawab 409 (sama dengan EXCLUDE ex_interval_predikat_tumpang, yang tetap menjadi penjaga terakhir).
 */
export function periksaRentang(items: readonly ItemIntervalPredikatDto[]): void {
  const urut = [...items].sort((a, b) => sen(a.nilai_min) - sen(b.nilai_min));
  if (new Set(urut.map((i) => i.predikat)).size !== urut.length) throw new UnprocessableEntityException('Setiap predikat hanya boleh muncul satu kali');
  for (const i of urut) {
    if (sen(i.nilai_min) > sen(i.nilai_maks)) throw new UnprocessableEntityException(`Predikat ${i.predikat}: nilai minimum tidak boleh melebihi nilai maksimum`);
  }
  for (let k = 1; k < urut.length; k++) {
    const sebelum = urut[k - 1]!;
    const ini = urut[k]!;
    if (sen(ini.nilai_min) <= sen(sebelum.nilai_maks)) throw new ConflictException(`Rentang bertabrakan: ${sebelum.predikat} dan ${ini.predikat}`);
    if (sen(ini.nilai_min) - sen(sebelum.nilai_maks) > 1) {
      throw new UnprocessableEntityException(`Ada celah antara ${sebelum.predikat} (sampai ${sebelum.nilai_maks}) dan ${ini.predikat} (mulai ${ini.nilai_min}); rentang harus bersambung per 0,01`);
    }
  }
  if (sen(urut[0]!.nilai_min) !== 0) throw new UnprocessableEntityException('Rentang harus dimulai dari 0');
  if (sen(urut[urut.length - 1]!.nilai_maks) !== 10000) throw new UnprocessableEntityException('Rentang harus berakhir di 100');
}

/**
 * Penyiapan tahun ajaran baru dari aplikasi (BUG-106): kurikulum default rombel per tingkat (`kurikulum_berlaku`, ADM-45) dan rentang
 * predikat per semester (`interval_predikat`, ADM-50). Tanpa keduanya, rombel di tahun ajaran baru ditolak dan rapor tanpa predikat.
 */
@Injectable()
export class PenyiapanService {
  constructor(private readonly tenant: TenantPrisma) {}

  // ─── Kurikulum berlaku ──────────────────────────────────────────────────────────────────────

  /** Nama kurikulum dari master yayasan (dibaca terpisah: tabelnya di schema lain, tanpa FK dari Prisma jenjang). */
  private async kurikulumDari(ids: string[]): Promise<Map<string, { kode: string; nama: string }>> {
    if (!ids.length) return new Map();
    const rows = await this.tenant.yayasan.kurikulum.findMany({ where: { id: { in: ids } }, select: { id: true, kode: true, nama: true } });
    return new Map(rows.map((k) => [k.id, { kode: k.kode, nama: k.nama }]));
  }

  async listBerlaku(q: ListKurikulumBerlakuQueryDto) {
    const rows = await this.tenant.db.kurikulumBerlaku.findMany({ where: q.id_tahun_ajaran ? { id_tahun_ajaran: q.id_tahun_ajaran } : {} });
    const nama = await this.kurikulumDari([...new Set(rows.map((r) => r.id_kurikulum))]);
    const items = rows
      .map((r) => keBerlaku(r, nama.get(r.id_kurikulum)))
      .sort((a, b) => Number(a.tingkat) - Number(b.tingkat) || (a.program_keahlian ?? '').localeCompare(b.program_keahlian ?? ''));
    const page = q.page ?? 1;
    const limit = q.limit ?? 100;
    return paged(items.slice((page - 1) * limit, page * limit), page, limit, items.length);
  }

  async pilihanKurikulum() {
    const rows = await this.tenant.yayasan.kurikulum.findMany({ orderBy: { kode: 'asc' } });
    const data: PilihanKurikulum[] = rows.map((k) => ({ id: k.id, kode: k.kode, nama: k.nama, jenis_penilaian: k.jenis_penilaian as PilihanKurikulum['jenis_penilaian'] }));
    return ok(data);
  }

  private async pastikanKurikulum(id: string) {
    if (!(await this.tenant.yayasan.kurikulum.findUnique({ where: { id }, select: { id: true } }))) {
      throw new UnprocessableEntityException('Kurikulum tidak ditemukan');
    }
  }

  async buatBerlaku(dto: CreateKurikulumBerlakuDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const sah = TINGKAT_JENJANG[jenjang];
    if (!sah.includes(dto.tingkat)) throw new UnprocessableEntityException(`Tingkat ${dto.tingkat} tidak berlaku untuk ${jenjang} (${sah.join(', ')})`);
    if (dto.program_keahlian && !adalahSmk(jenjang)) throw new UnprocessableEntityException('program_keahlian hanya untuk SMK');
    await this.pastikanKurikulum(dto.id_kurikulum);
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        if (!(await tx.tahunAjaran.findUnique({ where: { id: dto.id_tahun_ajaran }, select: { id: true } }))) throw new NotFoundException('Tahun ajaran tidak ditemukan');
        return tx.kurikulumBerlaku.create({
          data: { id_tahun_ajaran: dto.id_tahun_ajaran, tingkat: dto.tingkat, program_keahlian: dto.program_keahlian ?? null, id_kurikulum: dto.id_kurikulum },
        });
      });
      return ok(keBerlaku(row, (await this.kurikulumDari([row.id_kurikulum])).get(row.id_kurikulum)), 'Kurikulum berlaku ditambahkan');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('Tahun ajaran ini sudah punya kurikulum untuk tingkat dan peminatan itu');
      throw e;
    }
  }

  async ubahBerlaku(id: string, dto: UpdateKurikulumBerlakuDto, aktor: Aktor) {
    await this.pastikanKurikulum(dto.id_kurikulum);
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.kurikulumBerlaku.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Kurikulum berlaku tidak ditemukan');
      return tx.kurikulumBerlaku.update({ where: { id }, data: { id_kurikulum: dto.id_kurikulum } });
    });
    return ok(keBerlaku(row, (await this.kurikulumDari([row.id_kurikulum])).get(row.id_kurikulum)), 'Kurikulum berlaku diperbarui');
  }

  // ─── Interval predikat ──────────────────────────────────────────────────────────────────────

  /** Rentang umum semester itu (tanpa pengecualian per mapel atau tingkat), urut nilai tertinggi. */
  async listInterval(q: ListIntervalPredikatQueryDto) {
    const rows = await this.tenant.db.intervalPredikat.findMany({
      where: { id_semester: q.id_semester, id_mata_pelajaran: null, tingkat: null }, orderBy: { nilai_min: 'desc' },
    });
    return ok(rows.map(keInterval));
  }

  /**
   * Mengganti SELURUH rentang umum satu semester dalam satu transaksi: bila ada yang ditolak (mis. EXCLUDE di database), rentang lama
   * tetap utuh. Pengecualian per mapel atau tingkat tidak disentuh.
   */
  async gantiInterval(dto: ReplaceIntervalPredikatDto, aktor: Aktor) {
    periksaRentang(dto.items);
    const rows = await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.semester.findUnique({ where: { id: dto.id_semester }, select: { id: true } }))) throw new NotFoundException('Semester tidak ditemukan');
      await tx.intervalPredikat.deleteMany({ where: { id_semester: dto.id_semester, id_mata_pelajaran: null, tingkat: null } });
      await tx.intervalPredikat.createMany({
        data: dto.items.map((i) => ({
          id_semester: dto.id_semester, id_mata_pelajaran: null, tingkat: null, predikat: i.predikat, nilai_min: i.nilai_min, nilai_maks: i.nilai_maks,
          keterangan: i.keterangan?.trim() || null,
        })),
      });
      return tx.intervalPredikat.findMany({ where: { id_semester: dto.id_semester, id_mata_pelajaran: null, tingkat: null }, orderBy: { nilai_min: 'desc' } });
    });
    return ok(rows.map(keInterval), 'Rentang predikat disimpan');
  }
}
