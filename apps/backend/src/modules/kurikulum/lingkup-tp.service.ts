import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { faseUntukTingkat, TINGKAT_JENJANG, type LingkupMateri, type TujuanPembelajaran } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type {
  CreateLingkupMateriDto, CreateTpDto, ListLingkupMateriQueryDto, ListTpQueryDto, UpdateLingkupMateriDto, UpdateTpDto,
} from './lingkup-tp.dto';

type Tx = Prisma.TransactionClient;

/** Role yang mengelola LM dan TP tanpa batas mapel. Guru mapel hanya untuk mapel yang diampunya (kontrak: "WK, GM"). */
const ROLE_KELOLA = ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'] as const;

const keLm = (l: Prisma.LingkupMateriGetPayload<object>, jumlahTp: number): LingkupMateri => ({
  id: l.id, id_mata_pelajaran: l.id_mata_pelajaran, kode_lm: l.kode_lm, nama_lingkup_materi: l.nama_lingkup_materi, urutan: l.urutan, tingkat: l.tingkat, jumlah_tp: jumlahTp,
});

/**
 * Lingkup Materi dan Tujuan Pembelajaran (BUG-105; ADM-16). Tanpa keduanya mapel baru tidak punya kolom SLM, nilai akhir rapor kosong, dan
 * pengajuan rapor satu rombel tertahan. TP mewarisi tingkat dan fase dari LM-nya (tidak diterima dari klien), sama dengan cara grid nilai
 * memilih TP: mapel + tingkat rombel (atau tingkat kosong) + TP pusat atau TP khusus rombel itu.
 */
@Injectable()
export class LingkupTpService {
  constructor(private readonly tenant: TenantPrisma) {}

  /** Admin, WK, dan SUPER_ADMIN bebas; guru hanya untuk mapel yang ia ampu (pengampu aktif, semester mana pun). Selain itu 403. */
  private async pastikanBolehKelola(tx: Tx, user: AuthUser, idMapel: string): Promise<void> {
    if (hasRole(user, [...ROLE_KELOLA], this.tenant.jenjang)) return;
    const guru = await tx.guru.findFirst({ where: { id_user: user.sub, deleted_at: null, is_active: true }, select: { id: true } });
    const ampu = guru ? await tx.pengampuMapel.count({ where: { id_guru: guru.id, id_mata_pelajaran: idMapel, is_active: true } }) : 0;
    if (!ampu) throw new ForbiddenException('Anda bukan pengampu mapel ini');
  }

  private async mapelAda(tx: Tx, id: string) {
    const m = await tx.mataPelajaran.findUnique({ where: { id }, select: { id: true, tingkat: true } });
    if (!m) throw new NotFoundException('Mata pelajaran tidak ditemukan');
    return m;
  }

  private periksaTingkat(tingkat: string | null | undefined, tingkatMapel: string | null) {
    if (!tingkat) return;
    const sah = TINGKAT_JENJANG[this.tenant.jenjang];
    if (!sah.includes(tingkat)) throw new UnprocessableEntityException(`Tingkat ${tingkat} tidak berlaku untuk ${this.tenant.jenjang} (${sah.join(', ')})`);
    if (tingkatMapel && tingkatMapel !== tingkat) throw new UnprocessableEntityException(`Mapel ini untuk tingkat ${tingkatMapel}, bukan tingkat ${tingkat}`);
  }

  // ─── Lingkup Materi ─────────────────────────────────────────────────────────────────────────

  async listLm(q: ListLingkupMateriQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 100;
    const where: Prisma.LingkupMateriWhereInput = {
      id_mata_pelajaran: q.id_mata_pelajaran,
      ...(q.tingkat ? { OR: [{ tingkat: q.tingkat }, { tingkat: null }] } : {}),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.lingkupMateri.findMany({
        where, include: { _count: { select: { tujuan_pembelajaran: true } } }, orderBy: [{ urutan: 'asc' }, { kode_lm: 'asc' }], skip: (page - 1) * limit, take: limit,
      }),
      db.lingkupMateri.count({ where }),
    ]);
    return paged(rows.map((r) => keLm(r, r._count.tujuan_pembelajaran)), page, limit, total);
  }

  async buatLm(dto: CreateLingkupMateriDto, user: AuthUser, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const mapel = await this.mapelAda(tx, dto.id_mata_pelajaran);
      await this.pastikanBolehKelola(tx, user, dto.id_mata_pelajaran);
      this.periksaTingkat(dto.tingkat, mapel.tingkat);
      const tingkat = dto.tingkat || mapel.tingkat || null;
      if (await tx.lingkupMateri.findFirst({ where: { id_mata_pelajaran: dto.id_mata_pelajaran, tingkat, kode_lm: dto.kode_lm }, select: { id: true } })) {
        throw new ConflictException(`Kode LM ${dto.kode_lm} sudah dipakai di mapel ini${tingkat ? ` untuk tingkat ${tingkat}` : ''}`);
      }
      const urutan = dto.urutan ?? ((await tx.lingkupMateri.aggregate({ where: { id_mata_pelajaran: dto.id_mata_pelajaran, tingkat }, _max: { urutan: true } }))._max.urutan ?? 0) + 1;
      return tx.lingkupMateri.create({
        data: { id_mata_pelajaran: dto.id_mata_pelajaran, kode_lm: dto.kode_lm, nama_lingkup_materi: dto.nama_lingkup_materi, urutan, tingkat },
      });
    });
    return ok(keLm(row, 0), 'Lingkup materi ditambahkan');
  }

  async ubahLm(id: string, dto: UpdateLingkupMateriDto, user: AuthUser, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.lingkupMateri.findUnique({ where: { id } });
      if (!lama) throw new NotFoundException('Lingkup materi tidak ditemukan');
      await this.pastikanBolehKelola(tx, user, lama.id_mata_pelajaran);
      if (dto.kode_lm && dto.kode_lm !== lama.kode_lm
        && (await tx.lingkupMateri.findFirst({ where: { id_mata_pelajaran: lama.id_mata_pelajaran, tingkat: lama.tingkat, kode_lm: dto.kode_lm, id: { not: id } }, select: { id: true } }))) {
        throw new ConflictException(`Kode LM ${dto.kode_lm} sudah dipakai di mapel ini`);
      }
      return tx.lingkupMateri.update({ where: { id }, data: { kode_lm: dto.kode_lm, nama_lingkup_materi: dto.nama_lingkup_materi, urutan: dto.urutan } });
    });
    const jumlah = await this.tenant.db.tujuanPembelajaran.count({ where: { id_lingkup_materi: id } });
    return ok(keLm(row, jumlah), 'Lingkup materi diperbarui');
  }

  /** LM yang masih punya TP atau nilai ditolak 409 dengan jumlahnya (FK RESTRICT akan menolaknya juga, tetapi dengan pesan yang tidak jelas). */
  async hapusLm(id: string, user: AuthUser, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      const lm = await tx.lingkupMateri.findUnique({ where: { id }, select: { id_mata_pelajaran: true } });
      if (!lm) throw new NotFoundException('Lingkup materi tidak ditemukan');
      await this.pastikanBolehKelola(tx, user, lm.id_mata_pelajaran);
      const tp = await tx.tujuanPembelajaran.count({ where: { id_lingkup_materi: id } });
      const nilai = await tx.penilaianSumatif.count({ where: { id_lingkup_materi: id } });
      if (tp || nilai) throw new ConflictException(`Lingkup materi masih punya ${tp} TP dan ${nilai} nilai sumatif; hapus TP-nya dulu`);
      await tx.lingkupMateri.delete({ where: { id } });
    });
    return ok(null, 'Lingkup materi dihapus');
  }

  // ─── Tujuan Pembelajaran ────────────────────────────────────────────────────────────────────

  private async keTp(db: Pick<Tx, 'penilaianFormatif' | 'penilaianSumatif' | 'rombel'>, rows: (Prisma.TujuanPembelajaranGetPayload<{ include: { lingkup_materi: { select: { kode_lm: true } } } }>)[]): Promise<TujuanPembelajaran[]> {
    const ids = rows.map((r) => r.id);
    const idRombel = [...new Set(rows.map((r) => r.id_rombel).filter((x): x is string => !!x))];
    const [formatif, sumatif, rombel] = ids.length
      ? await Promise.all([
          db.penilaianFormatif.groupBy({ by: ['id_tujuan_pembelajaran'], where: { id_tujuan_pembelajaran: { in: ids } }, _count: { _all: true } }),
          db.penilaianSumatif.groupBy({ by: ['id_tujuan_pembelajaran'], where: { id_tujuan_pembelajaran: { in: ids } }, _count: { _all: true } }),
          idRombel.length ? db.rombel.findMany({ where: { id: { in: idRombel } }, select: { id: true, nama_rombel: true } }) : Promise.resolve([]),
        ])
      : [[], [], []];
    const hitung = new Map<string, number>();
    for (const g of [...formatif, ...sumatif]) if (g.id_tujuan_pembelajaran) hitung.set(g.id_tujuan_pembelajaran, (hitung.get(g.id_tujuan_pembelajaran) ?? 0) + g._count._all);
    const namaRombel = new Map(rombel.map((r) => [r.id, r.nama_rombel]));
    return rows.map((r) => ({
      id: r.id, id_mata_pelajaran: r.id_mata_pelajaran, id_lingkup_materi: r.id_lingkup_materi, kode_lm: r.lingkup_materi?.kode_lm ?? null, kode_tp: r.kode_tp,
      deskripsi_tp: r.deskripsi_tp, urutan: r.urutan, id_rombel: r.id_rombel, nama_rombel: r.id_rombel ? (namaRombel.get(r.id_rombel) ?? null) : null,
      tingkat: r.tingkat, fase: r.fase, jumlah_nilai: hitung.get(r.id) ?? 0,
    }));
  }

  async listTp(q: ListTpQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 100;
    const where: Prisma.TujuanPembelajaranWhereInput = { id_mata_pelajaran: q.id_mata_pelajaran, ...(q.id_lingkup_materi ? { id_lingkup_materi: q.id_lingkup_materi } : {}) };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.tujuanPembelajaran.findMany({
        where, include: { lingkup_materi: { select: { kode_lm: true } } }, orderBy: [{ urutan: 'asc' }, { kode_tp: 'asc' }], skip: (page - 1) * limit, take: limit,
      }),
      db.tujuanPembelajaran.count({ where }),
    ]);
    return paged(await this.keTp(db, rows), page, limit, total);
  }

  async buatTp(dto: CreateTpDto, user: AuthUser, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      await this.mapelAda(tx, dto.id_mata_pelajaran);
      await this.pastikanBolehKelola(tx, user, dto.id_mata_pelajaran);
      const lm = await tx.lingkupMateri.findUnique({ where: { id: dto.id_lingkup_materi }, select: { id_mata_pelajaran: true, tingkat: true } });
      if (!lm) throw new UnprocessableEntityException('Lingkup materi tidak ditemukan');
      if (lm.id_mata_pelajaran !== dto.id_mata_pelajaran) throw new UnprocessableEntityException('Lingkup materi itu bukan milik mapel ini');
      const idRombel = dto.id_rombel ?? null;
      if (idRombel) {
        const rombel = await tx.rombel.findUnique({ where: { id: idRombel }, select: { kelas: { select: { tingkat: true } } } });
        if (!rombel) throw new UnprocessableEntityException('Rombel tidak ditemukan');
        if (lm.tingkat && rombel.kelas.tingkat !== lm.tingkat) {
          throw new UnprocessableEntityException(`Lingkup materi ini untuk tingkat ${lm.tingkat}, sedangkan rombel itu tingkat ${rombel.kelas.tingkat}`);
        }
      }
      if (await tx.tujuanPembelajaran.findFirst({ where: { id_mata_pelajaran: dto.id_mata_pelajaran, tingkat: lm.tingkat, kode_tp: dto.kode_tp, id_rombel: idRombel }, select: { id: true } })) {
        throw new ConflictException(`Kode TP ${dto.kode_tp} sudah dipakai di mapel ini${lm.tingkat ? ` untuk tingkat ${lm.tingkat}` : ''}`);
      }
      const urutan = dto.urutan ?? ((await tx.tujuanPembelajaran.aggregate({ where: { id_lingkup_materi: dto.id_lingkup_materi }, _max: { urutan: true } }))._max.urutan ?? 0) + 1;
      const guru = await tx.guru.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
      return tx.tujuanPembelajaran.create({
        data: {
          id_mata_pelajaran: dto.id_mata_pelajaran, id_lingkup_materi: dto.id_lingkup_materi, id_guru_pembuat: guru?.id ?? null, id_rombel: idRombel,
          kode_tp: dto.kode_tp, deskripsi_tp: dto.deskripsi_tp, urutan, tingkat: lm.tingkat, fase: lm.tingkat ? faseUntukTingkat(lm.tingkat) : null,
        },
        include: { lingkup_materi: { select: { kode_lm: true } } },
      });
    });
    return ok((await this.keTp(this.tenant.db, [row]))[0]!, 'Tujuan pembelajaran ditambahkan');
  }

  async ubahTp(id: string, dto: UpdateTpDto, user: AuthUser, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.tujuanPembelajaran.findUnique({ where: { id } });
      if (!lama) throw new NotFoundException('Tujuan pembelajaran tidak ditemukan');
      await this.pastikanBolehKelola(tx, user, lama.id_mata_pelajaran);
      if (dto.kode_tp && dto.kode_tp !== lama.kode_tp
        && (await tx.tujuanPembelajaran.findFirst({ where: { id_mata_pelajaran: lama.id_mata_pelajaran, tingkat: lama.tingkat, kode_tp: dto.kode_tp, id_rombel: lama.id_rombel, id: { not: id } }, select: { id: true } }))) {
        throw new ConflictException(`Kode TP ${dto.kode_tp} sudah dipakai di mapel ini`);
      }
      return tx.tujuanPembelajaran.update({
        where: { id }, data: { kode_tp: dto.kode_tp, deskripsi_tp: dto.deskripsi_tp, urutan: dto.urutan }, include: { lingkup_materi: { select: { kode_lm: true } } },
      });
    });
    return ok((await this.keTp(this.tenant.db, [row]))[0]!, 'Tujuan pembelajaran diperbarui');
  }

  /** TP yang sudah dipakai nilai ditolak 409 dengan jumlahnya: menghapusnya menghilangkan nilai atau mengubah arti nilai lama. */
  async hapusTp(id: string, user: AuthUser, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      const tp = await tx.tujuanPembelajaran.findUnique({ where: { id }, select: { id_mata_pelajaran: true } });
      if (!tp) throw new NotFoundException('Tujuan pembelajaran tidak ditemukan');
      await this.pastikanBolehKelola(tx, user, tp.id_mata_pelajaran);
      const formatif = await tx.penilaianFormatif.count({ where: { id_tujuan_pembelajaran: id } });
      const sumatif = await tx.penilaianSumatif.count({ where: { id_tujuan_pembelajaran: id } });
      if (formatif || sumatif) throw new ConflictException(`TP sudah dipakai ${formatif} nilai formatif dan ${sumatif} nilai sumatif`);
      await tx.tujuanPembelajaran.delete({ where: { id } });
    });
    return ok(null, 'Tujuan pembelajaran dihapus');
  }
}
