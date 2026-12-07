import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { adalahSmk, TINGKAT_JENJANG, type IntervalPredikat, type KurikulumBerlaku, type PilihanKurikulum } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { MemoryCache } from '../../common/cache';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type {
  CreateKurikulumBerlakuDto, ItemIntervalPredikatDto, ListIntervalPredikatQueryDto, ListKurikulumBerlakuQueryDto, ReplaceIntervalPredikatDto,
  UpdateKurikulumBerlakuDto,
} from './penyiapan.dto';

type BarisBerlaku = Prisma.KurikulumBerlakuGetPayload<object>;
type BarisInterval = Prisma.IntervalPredikatGetPayload<object>;

const keBerlaku = (
  b: BarisBerlaku,
  k: { kode: string; nama: string } | undefined,
  stat?: { rombel_total: number; rombel_cocok: number },
): KurikulumBerlaku => ({
  id: b.id, id_tahun_ajaran: b.id_tahun_ajaran, tingkat: b.tingkat, program_keahlian: b.program_keahlian, id_kurikulum: b.id_kurikulum,
  kode_kurikulum: k?.kode ?? null, nama_kurikulum: k?.nama ?? null,
  ...(stat ? { rombel_total: stat.rombel_total, rombel_cocok: stat.rombel_cocok } : {}),
});

const pesanSinkron = (dasar: string, s: { diperbarui: number; dilewati: number }): string => {
  if (s.diperbarui > 0 && s.dilewati > 0) {
    return `${dasar} (${s.diperbarui} rombel ikut diperbarui; ${s.dilewati} rombel dilewati karena sudah memiliki rapor atau terkunci)`;
  }
  if (s.diperbarui > 0) return `${dasar} (${s.diperbarui} rombel ikut diperbarui)`;
  if (s.dilewati > 0) return `${dasar} (${s.dilewati} rombel dilewati karena sudah memiliki rapor atau terkunci)`;
  return dasar;
};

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
  private readonly cacheKurikulum = new MemoryCache<PilihanKurikulum[]>({ ttlMs: 5 * 60_000, maxEntries: 1 });

  constructor(private readonly tenant: TenantPrisma) {}

  // ─── Kurikulum berlaku ──────────────────────────────────────────────────────────────────────

  /** Nama kurikulum dari master yayasan (dibaca terpisah: tabelnya di schema lain, tanpa FK dari Prisma jenjang). */
  private async kurikulumDari(ids: string[]): Promise<Map<string, { kode: string; nama: string }>> {
    if (!ids.length) return new Map();
    const rows = await this.tenant.yayasan.kurikulum.findMany({ where: { id: { in: ids } }, select: { id: true, kode: true, nama: true } });
    return new Map(rows.map((k) => [k.id, { kode: k.kode, nama: k.nama }]));
  }

  async listBerlaku(q: ListKurikulumBerlakuQueryDto) {
    const db = this.tenant.db;
    const rows = await db.kurikulumBerlaku.findMany({ where: q.id_tahun_ajaran ? { id_tahun_ajaran: q.id_tahun_ajaran } : {} });
    const [nama, statMap] = await Promise.all([
      this.kurikulumDari([...new Set(rows.map((r) => r.id_kurikulum))]),
      this.statistikRombelBerlaku(db, rows.map((r) => r.id)),
    ]);
    const items = rows
      .map((r) => keBerlaku(r, nama.get(r.id_kurikulum), statMap.get(r.id)))
      .sort((a, b) => Number(a.tingkat) - Number(b.tingkat) || (a.program_keahlian ?? '').localeCompare(b.program_keahlian ?? ''));
    const page = q.page ?? 1;
    const limit = q.limit ?? 100;
    return paged(items.slice((page - 1) * limit, page * limit), page, limit, items.length);
  }

  private async statistikRombelBerlaku(
    db: Prisma.TransactionClient | typeof this.tenant.db,
    ids: string[],
  ): Promise<Map<string, { rombel_total: number; rombel_cocok: number }>> {
    if (!ids.length || typeof db.$queryRaw !== 'function') return new Map();
    const rows = await db.$queryRaw<{ id: string; rombel_total: number; rombel_cocok: number }[]>`
      SELECT kb.id,
             count(r.id)::int AS rombel_total,
             count(r.id) FILTER (WHERE r.id_kurikulum = kb.id_kurikulum)::int AS rombel_cocok
      FROM kurikulum_berlaku kb
      LEFT JOIN semester s ON s.id_tahun_ajaran = kb.id_tahun_ajaran
      LEFT JOIN rombel r ON r.id_semester = s.id
        AND EXISTS (
          SELECT 1 FROM kelas k
          WHERE k.id = r.id_kelas
            AND k.tingkat = kb.tingkat
            AND (
              (kb.program_keahlian IS NOT NULL AND k.program_keahlian = kb.program_keahlian)
              OR (
                kb.program_keahlian IS NULL
                AND NOT EXISTS (
                  SELECT 1 FROM kurikulum_berlaku kb2
                  WHERE kb2.id_tahun_ajaran = kb.id_tahun_ajaran
                    AND kb2.tingkat = kb.tingkat
                    AND kb2.program_keahlian IS NOT NULL
                    AND kb2.program_keahlian = k.program_keahlian
                )
              )
            )
        )
      WHERE kb.id = ANY(${ids}::uuid[])
      GROUP BY kb.id`;
    return new Map(rows.map((r) => [r.id, { rombel_total: Number(r.rombel_total), rombel_cocok: Number(r.rombel_cocok) }]));
  }

  /**
   * Menyinkronkan `rombel.id_kurikulum` untuk seluruh rombel aktif/mendatang dalam cakupan baris `kurikulum_berlaku` ini.
   * Rombel yang sudah memiliki rapor terkunci/diajukan atau rapor dengan jenis kurikulum berbeda dilewati agar integritas rapor tetap aman.
   */
  private async sinkronRombelBerlaku(
    tx: Prisma.TransactionClient,
    row: BarisBerlaku,
    jenisPenilaian: string | null,
  ): Promise<{ diperbarui: number; dilewati: number }> {
    if (typeof tx.$queryRaw !== 'function' || typeof tx.$executeRaw !== 'function') {
      return { diperbarui: 0, dilewati: 0 };
    }
    const kandidat = await tx.$queryRaw<{ id: string; boleh_ubah: boolean }[]>`
      SELECT r.id,
             (
               NOT EXISTS (
                 SELECT 1 FROM rapor_catatan rc
                 WHERE rc.id_rombel = r.id AND (rc.is_locked OR rc.status_rapor <> 'DRAFT')
               )
               AND NOT EXISTS (
                 SELECT 1 FROM rapor_intrakurikuler ri
                 WHERE ri.id_rombel = r.id
                   AND (ri.is_locked OR (${jenisPenilaian}::varchar IS NOT NULL AND ri.jenis_kurikulum <> ${jenisPenilaian}::varchar))
               )
             ) AS boleh_ubah
      FROM rombel r
      JOIN semester s ON s.id = r.id_semester
      JOIN kelas k ON k.id = r.id_kelas
      WHERE s.id_tahun_ajaran = ${row.id_tahun_ajaran}::uuid
        AND NOT fn_semester_lampau(r.id_semester)
        AND k.tingkat = ${row.tingkat}::varchar
        AND r.id_kurikulum <> ${row.id_kurikulum}::uuid
        AND (
          (${row.program_keahlian}::varchar IS NOT NULL AND k.program_keahlian = ${row.program_keahlian}::varchar)
          OR (
            ${row.program_keahlian}::varchar IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM kurikulum_berlaku kb2
              WHERE kb2.id_tahun_ajaran = ${row.id_tahun_ajaran}::uuid
                AND kb2.tingkat = ${row.tingkat}::varchar
                AND kb2.program_keahlian IS NOT NULL
                AND kb2.program_keahlian = k.program_keahlian
            )
          )
        )
      FOR UPDATE OF r`;
    const boleh = kandidat.filter((k) => k.boleh_ubah).map((k) => k.id);
    const dilewati = kandidat.length - boleh.length;
    if (boleh.length > 0) {
      await tx.$executeRaw`
        UPDATE rombel
        SET id_kurikulum = ${row.id_kurikulum}::uuid, updated_at = now()
        WHERE id = ANY(${boleh}::uuid[])`;
    }
    return { diperbarui: boleh.length, dilewati };
  }

  async pilihanKurikulum() {
    const data = await this.cacheKurikulum.getOrLoad('semua', async () => {
      const rows = await this.tenant.yayasan.kurikulum.findMany({ orderBy: { kode: 'asc' } });
      return rows.map((k): PilihanKurikulum => ({
        id: k.id, kode: k.kode, nama: k.nama, jenis_penilaian: k.jenis_penilaian as PilihanKurikulum['jenis_penilaian'],
      }));
    });
    return ok(data);
  }

  private async pastikanKurikulum(id: string): Promise<{ id: string; jenis_penilaian: string | null }> {
    const kur = await this.tenant.yayasan.kurikulum.findUnique({ where: { id }, select: { id: true, jenis_penilaian: true } });
    if (!kur) throw new UnprocessableEntityException('Kurikulum tidak ditemukan');
    return { id: kur.id, jenis_penilaian: kur.jenis_penilaian ?? null };
  }

  async buatBerlaku(dto: CreateKurikulumBerlakuDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const sah = TINGKAT_JENJANG[jenjang];
    if (!sah.includes(dto.tingkat)) throw new UnprocessableEntityException(`Tingkat ${dto.tingkat} tidak berlaku untuk ${jenjang} (${sah.join(', ')})`);
    if (dto.program_keahlian && !adalahSmk(jenjang)) throw new UnprocessableEntityException('program_keahlian hanya untuk SMK');
    const kur = await this.pastikanKurikulum(dto.id_kurikulum);
    try {
      const { row, sinkron } = await this.tenant.transaksi(aktor, async (tx) => {
        if (!(await tx.tahunAjaran.findUnique({ where: { id: dto.id_tahun_ajaran }, select: { id: true } }))) throw new NotFoundException('Tahun ajaran tidak ditemukan');
        const dibuat = await tx.kurikulumBerlaku.create({
          data: { id_tahun_ajaran: dto.id_tahun_ajaran, tingkat: dto.tingkat, program_keahlian: dto.program_keahlian ?? null, id_kurikulum: dto.id_kurikulum },
        });
        const s = dto.terapkan_ke_rombel ? await this.sinkronRombelBerlaku(tx, dibuat, kur.jenis_penilaian) : { diperbarui: 0, dilewati: 0 };
        return { row: dibuat, sinkron: s };
      });
      return ok(
        keBerlaku(row, (await this.kurikulumDari([row.id_kurikulum])).get(row.id_kurikulum)),
        pesanSinkron('Kurikulum berlaku ditambahkan', sinkron),
      );
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('Tahun ajaran ini sudah punya kurikulum untuk tingkat dan peminatan itu');
      throw e;
    }
  }

  async ubahBerlaku(id: string, dto: UpdateKurikulumBerlakuDto, aktor: Aktor) {
    const kur = await this.pastikanKurikulum(dto.id_kurikulum);
    const { row, sinkron } = await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.kurikulumBerlaku.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Kurikulum berlaku tidak ditemukan');
      const diubah = await tx.kurikulumBerlaku.update({ where: { id }, data: { id_kurikulum: dto.id_kurikulum } });
      const s = dto.terapkan_ke_rombel !== false ? await this.sinkronRombelBerlaku(tx, diubah, kur.jenis_penilaian) : { diperbarui: 0, dilewati: 0 };
      return { row: diubah, sinkron: s };
    });
    return ok(
      keBerlaku(row, (await this.kurikulumDari([row.id_kurikulum])).get(row.id_kurikulum)),
      pesanSinkron('Kurikulum berlaku diperbarui', sinkron),
    );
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
