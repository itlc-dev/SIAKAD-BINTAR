import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { adalahSmk, type KelompokMapel, type MataPelajaran, type Pengampu } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreateMapelDto, CreatePengampuDto, ListMapelQueryDto, ListPengampuQueryDto, UpdateMapelDto } from './kurikulum.dto';

type BarisMapel = Prisma.MataPelajaranGetPayload<object>;
const sertakanPengampu = {
  guru: { select: { nama_lengkap: true } },
  mata_pelajaran: { select: { kode_mapel: true, nama_mapel: true } },
  rombel: { select: { nama_rombel: true } },
} as const;
type BarisPengampu = Prisma.PengampuMapelGetPayload<{ include: typeof sertakanPengampu }>;

export const keMapel = (m: BarisMapel): MataPelajaran => ({
  id: m.id, id_induk: m.id_induk, kode_mapel: m.kode_mapel, nama_mapel: m.nama_mapel, nama_rapor: m.nama_rapor,
  kelompok_mapel: m.kelompok_mapel as KelompokMapel, tingkat: m.tingkat, fase: m.fase as MataPelajaran['fase'],
  jam_per_minggu: m.jam_per_minggu, program_keahlian: m.program_keahlian as MataPelajaran['program_keahlian'],
  urutan_rapor: m.urutan_rapor, is_muatan_lokal: m.is_muatan_lokal, is_active: m.is_active,
  created_at: m.created_at.toISOString(), updated_at: m.updated_at.toISOString(),
});

export const kePengampu = (p: BarisPengampu): Pengampu => ({
  id: p.id, id_guru: p.id_guru, id_mata_pelajaran: p.id_mata_pelajaran, id_rombel: p.id_rombel, id_semester: p.id_semester,
  is_active: p.is_active, nama_guru: p.guru.nama_lengkap, kode_mapel: p.mata_pelajaran.kode_mapel, nama_mapel: p.mata_pelajaran.nama_mapel,
  nama_rombel: p.rombel.nama_rombel, created_at: p.created_at.toISOString(),
});

/** Role yang boleh mengatur kurikulum (API_AND_DB_LOGIC.md §1: AJ, WK). */
export const ROLE_KURIKULUM = ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'] as const;

/** Modul `kurikulum` bagian mapel dan pengampu (F3-02 MVP). Penulisan lewat transaksi(aktor) supaya audit tahu pelakunya. */
@Injectable()
export class KurikulumService {
  constructor(private readonly tenant: TenantPrisma) {}

  // ─── Mata pelajaran ───────────────────────────────────────────────────────────────────────────

  async listMapel(q: ListMapelQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.MataPelajaranWhereInput = {
      ...(q.q ? { OR: [{ kode_mapel: { contains: q.q, mode: 'insensitive' } }, { nama_mapel: { contains: q.q, mode: 'insensitive' } }] } : {}),
      ...(q.tingkat ? { tingkat: q.tingkat } : {}),
      ...(q.kelompok_mapel ? { kelompok_mapel: q.kelompok_mapel } : {}),
      ...(q.is_active !== undefined ? { is_active: q.is_active } : {}),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.mataPelajaran.findMany({ where, orderBy: [{ urutan_rapor: 'asc' }, { kode_mapel: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.mataPelajaran.count({ where }),
    ]);
    return paged(rows.map(keMapel), page, limit, total);
  }

  async buatMapel(dto: CreateMapelDto, aktor: Aktor) {
    this.periksaProgram(dto.program_keahlian);
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      if (await tx.mataPelajaran.findFirst({ where: { kode_mapel: dto.kode_mapel }, select: { id: true } })) {
        throw new ConflictException(`Kode mapel ${dto.kode_mapel} sudah dipakai`);
      }
      return tx.mataPelajaran.create({ data: { ...dto } });
    });
    return ok(keMapel(row), 'Mata pelajaran ditambahkan');
  }

  async ubahMapel(id: string, dto: UpdateMapelDto, aktor: Aktor) {
    this.periksaProgram(dto.program_keahlian);
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.mataPelajaran.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Mata pelajaran tidak ditemukan');
      return tx.mataPelajaran.update({ where: { id }, data: { ...dto } });
    });
    return ok(keMapel(row), 'Mata pelajaran diperbarui');
  }

  private periksaProgram(program: string | undefined) {
    if (program && !adalahSmk(this.tenant.jenjang)) throw new UnprocessableEntityException('program_keahlian hanya untuk SMK');
  }

  // ─── Pengampu ─────────────────────────────────────────────────────────────────────────────────

  /** Selain admin/wakasek/kepala sekolah (baca saja, BUG-027), user (GURU) hanya melihat pengampu miliknya sendiri. */
  async listPengampu(q: ListPengampuQueryDto, user: AuthUser) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 50;
    const admin = hasRole(user, ['SUPER_ADMIN', ...ROLE_KURIKULUM, 'KEPALA_SEKOLAH'], this.tenant.jenjang);
    const where: Prisma.PengampuMapelWhereInput = {
      ...(q.id_semester ? { id_semester: q.id_semester } : {}),
      ...(q.id_rombel ? { id_rombel: q.id_rombel } : {}),
      ...(q.id_guru ? { id_guru: q.id_guru } : {}),
      ...(q.id_mata_pelajaran ? { id_mata_pelajaran: q.id_mata_pelajaran } : {}),
      ...(admin ? {} : { guru: { id_user: user.sub } }),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.pengampuMapel.findMany({
        where, include: sertakanPengampu, skip: (page - 1) * limit, take: limit,
        orderBy: [{ rombel: { nama_rombel: 'asc' } }, { mata_pelajaran: { urutan_rapor: 'asc' } }, { id: 'asc' }],
      }),
      db.pengampuMapel.count({ where }),
    ]);
    return paged(rows.map(kePengampu), page, limit, total);
  }

  async buatPengampu(dto: CreatePengampuDto, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      // Berurutan, bukan Promise.all: satu transaksi = satu koneksi (CLAUDE.md §3.2).
      const guru = await tx.guru.findFirst({ where: { id: dto.id_guru, deleted_at: null }, select: { is_active: true } });
      const mapel = await tx.mataPelajaran.findUnique({ where: { id: dto.id_mata_pelajaran }, select: { is_active: true } });
      const rombel = await tx.rombel.findUnique({ where: { id: dto.id_rombel }, select: { id_semester: true } });
      if (!guru) throw new UnprocessableEntityException('Guru tidak ditemukan');
      if (!guru.is_active) throw new ConflictException('Guru sudah nonaktif');
      if (!mapel) throw new UnprocessableEntityException('Mata pelajaran tidak ditemukan');
      if (!mapel.is_active) throw new ConflictException('Mata pelajaran sudah nonaktif');
      if (!rombel) throw new UnprocessableEntityException('Rombel tidak ditemukan');
      if (rombel.id_semester !== dto.id_semester) throw new UnprocessableEntityException('Rombel bukan milik semester itu');
      if (await tx.pengampuMapel.findFirst({ where: { ...dto }, select: { id: true } })) {
        throw new ConflictException('Guru sudah mengampu mapel ini di rombel tersebut');
      }
      return tx.pengampuMapel.create({ data: { ...dto }, include: sertakanPengampu });
    });
    return ok(kePengampu(row), 'Pengampu ditambahkan');
  }

  /** Pengampu yang sudah dipakai jadwal atau nilai ditolak 409 dengan jumlahnya, supaya admin tahu alasannya. */
  async hapusPengampu(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.pengampuMapel.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Pengampu tidak ditemukan');
      const jadwal = await tx.jadwalPelajaran.count({ where: { id_pengampu: id } });
      const nilai = await tx.penilaianSumatif.count({ where: { id_pengampu: id } });
      if (jadwal || nilai) throw new ConflictException(`Pengampu masih dipakai ${jadwal} jadwal dan ${nilai} nilai sumatif`);
      await tx.pengampuMapel.delete({ where: { id } });
    });
    return ok(null, 'Pengampu dihapus');
  }
}
