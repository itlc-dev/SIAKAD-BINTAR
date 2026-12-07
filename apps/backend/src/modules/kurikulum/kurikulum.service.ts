import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { adalahSmk, faseUntukTingkat, TINGKAT_JENJANG, type Agama, type KelompokMapel, type MataPelajaran, type Pengampu } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import { pastikanSemesterBelumLampau } from '../../common/semester-lampau';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreateMapelDto, CreatePengampuDto, ListMapelQueryDto, ListPengampuQueryDto, UpdateMapelDto, UpdatePengampuDto } from './kurikulum.dto';

type BarisMapel = Prisma.MataPelajaranGetPayload<object>;
const sertakanPengampu = {
  guru: { select: { nama_lengkap: true } },
  mata_pelajaran: { select: { kode_mapel: true, nama_mapel: true } },
  rombel: { select: { nama_rombel: true, kelas: { select: { tingkat: true } } } },
} as const;
type BarisPengampu = Prisma.PengampuMapelGetPayload<{ include: typeof sertakanPengampu }>;

export const keMapel = (m: BarisMapel): MataPelajaran => ({
  id: m.id, id_induk: m.id_induk, kode_mapel: m.kode_mapel, nama_mapel: m.nama_mapel, nama_rapor: m.nama_rapor,
  kelompok_mapel: m.kelompok_mapel as KelompokMapel, tingkat: m.tingkat, fase: m.fase as MataPelajaran['fase'],
  jam_per_minggu: m.jam_per_minggu, program_keahlian: m.program_keahlian as MataPelajaran['program_keahlian'],
  urutan_rapor: m.urutan_rapor, is_muatan_lokal: m.is_muatan_lokal, untuk_agama: m.untuk_agama as Agama | null, is_active: m.is_active,
  created_at: m.created_at.toISOString(), updated_at: m.updated_at.toISOString(),
});

export const kePengampu = (p: BarisPengampu): Pengampu => ({
  id: p.id, id_guru: p.id_guru, id_mata_pelajaran: p.id_mata_pelajaran, id_rombel: p.id_rombel, id_semester: p.id_semester,
  is_active: p.is_active, nama_guru: p.guru.nama_lengkap, kode_mapel: p.mata_pelajaran.kode_mapel, nama_mapel: p.mata_pelajaran.nama_mapel,
  nama_rombel: p.rombel.nama_rombel, ...(p.rombel.kelas?.tingkat ? { tingkat: p.rombel.kelas.tingkat } : {}), created_at: p.created_at.toISOString(),
});

/** Fase mapel mengikuti tingkat; tingkat kosong (semua tingkat) = tanpa fase. */
const faseMapel = (tingkat: string | null) => (tingkat ? faseUntukTingkat(tingkat) : null);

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
    // Pencarian teks dan filter tingkat sama-sama OR, jadi digabung lewat AND supaya tidak saling menimpa.
    const syarat: Prisma.MataPelajaranWhereInput[] = [];
    if (q.q) syarat.push({ OR: [{ kode_mapel: { contains: q.q, mode: 'insensitive' } }, { nama_mapel: { contains: q.q, mode: 'insensitive' } }] });
    // Mapel tanpa tingkat berlaku untuk semua tingkat, jadi ikut tampil pada filter tingkat mana pun (BUG-109).
    if (q.tingkat) syarat.push({ OR: [{ tingkat: q.tingkat }, { tingkat: null }] });
    const where: Prisma.MataPelajaranWhereInput = {
      ...(syarat.length ? { AND: syarat } : {}),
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

  /**
   * `fase` dari klien diabaikan: selalu diturunkan dari `tingkat` (BUG-108), sama dengan kelas. Tingkat kosong berarti mapel berlaku
   * untuk semua tingkat, jadi fasenya kosong (mengikuti kelas tempat mapel dipasang).
   */
  async buatMapel(dto: CreateMapelDto, aktor: Aktor) {
    this.periksaProgram(dto.program_keahlian);
    this.periksaTingkat(dto.tingkat);
    const tingkat = dto.tingkat || null;
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      if (await tx.mataPelajaran.findFirst({ where: { kode_mapel: dto.kode_mapel }, select: { id: true } })) {
        throw new ConflictException(`Kode mapel ${dto.kode_mapel} sudah dipakai`);
      }
      return tx.mataPelajaran.create({ data: { ...dto, tingkat, fase: faseMapel(tingkat) } });
    });
    return ok(keMapel(row), 'Mata pelajaran ditambahkan');
  }

  async ubahMapel(id: string, dto: UpdateMapelDto, aktor: Aktor) {
    this.periksaProgram(dto.program_keahlian);
    this.periksaTingkat(dto.tingkat);
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.mataPelajaran.findUnique({ where: { id }, select: { tingkat: true, program_keahlian: true } });
      if (!lama) throw new NotFoundException('Mata pelajaran tidak ditemukan');
      // undefined = tidak diubah; null atau kosong = dikosongkan. Fase selalu mengikuti tingkat akhir, jadi menyimpan ulang juga memperbaiki data lama.
      const tingkat = dto.tingkat === undefined ? lama.tingkat : dto.tingkat || null;
      const program = dto.program_keahlian === undefined ? lama.program_keahlian : dto.program_keahlian || null;
      if (dto.tingkat !== undefined || dto.program_keahlian !== undefined) await this.periksaPengampuAktif(tx, id, tingkat, program);
      return tx.mataPelajaran.update({ where: { id }, data: { ...dto, ...(dto.tingkat !== undefined ? { tingkat } : {}), fase: faseMapel(tingkat) } });
    });
    return ok(keMapel(row), 'Mata pelajaran diperbarui');
  }

  private periksaProgram(program: string | undefined) {
    if (program && !adalahSmk(this.tenant.jenjang)) throw new UnprocessableEntityException('program_keahlian hanya untuk SMK');
  }

  /** Tingkat harus sah untuk jenjang aktif (BUG-107). Kosong = semua tingkat. */
  private periksaTingkat(tingkat: string | null | undefined) {
    if (!tingkat) return;
    const sah = TINGKAT_JENJANG[this.tenant.jenjang];
    if (!sah.includes(tingkat)) throw new UnprocessableEntityException(`Tingkat ${tingkat} tidak berlaku untuk ${this.tenant.jenjang} (${sah.join(', ')})`);
  }

  /**
   * Tingkat atau peminatan mapel tidak boleh diganti bila mapel itu sudah dipasang (pengampu aktif) di rombel yang kelasnya berbeda:
   * jalan memutar ini akan membuat rapor rombel tersebut mewajibkan mapel yang bukan untuknya (BUG-107).
   */
  private async periksaPengampuAktif(tx: Prisma.TransactionClient, idMapel: string, tingkat: string | null, program: string | null) {
    const tidakCocok: Prisma.KelasWhereInput[] = [];
    if (tingkat) tidakCocok.push({ tingkat: { not: tingkat } });
    if (program) tidakCocok.push({ OR: [{ program_keahlian: null }, { program_keahlian: { not: program } }] });
    if (!tidakCocok.length) return;
    const n = await tx.pengampuMapel.count({ where: { id_mata_pelajaran: idMapel, is_active: true, rombel: { kelas: { OR: tidakCocok } } } });
    if (n) throw new ConflictException(`Mapel ini masih dipasang sebagai pengampu aktif di ${n} rombel yang tingkat atau peminatannya berbeda; hapus pengampu itu lebih dulu`);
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
      // Rombel dikunci dulu: dua admin yang memasang pengampu mapel yang sama tidak boleh sama-sama lolos pemeriksaan di bawah (BUG-080).
      await tx.$queryRaw`SELECT id FROM rombel WHERE id = ${dto.id_rombel}::uuid FOR UPDATE`;
      // Berurutan, bukan Promise.all: satu transaksi = satu koneksi (CLAUDE.md §3.2).
      const guru = await tx.guru.findFirst({ where: { id: dto.id_guru, deleted_at: null }, select: { is_active: true } });
      const mapel = await tx.mataPelajaran.findUnique({ where: { id: dto.id_mata_pelajaran }, select: { is_active: true, tingkat: true, program_keahlian: true } });
      const rombel = await tx.rombel.findUnique({
        where: { id: dto.id_rombel }, select: { id_semester: true, kelas: { select: { tingkat: true, program_keahlian: true } } },
      });
      if (!guru) throw new UnprocessableEntityException('Guru tidak ditemukan');
      if (!guru.is_active) throw new ConflictException('Guru sudah nonaktif');
      if (!mapel) throw new UnprocessableEntityException('Mata pelajaran tidak ditemukan');
      if (!mapel.is_active) throw new ConflictException('Mata pelajaran sudah nonaktif');
      if (!rombel) throw new UnprocessableEntityException('Rombel tidak ditemukan');
      if (rombel.id_semester !== dto.id_semester) throw new UnprocessableEntityException('Rombel bukan milik semester itu');
      await pastikanSemesterBelumLampau(tx, dto.id_semester);
      // Mapel tanpa tingkat atau tanpa peminatan berlaku untuk semua; selain itu harus cocok dengan kelas rombel (BUG-107).
      if (mapel.tingkat && mapel.tingkat !== rombel.kelas.tingkat) {
        throw new UnprocessableEntityException(`Mapel ini untuk tingkat ${mapel.tingkat}, sedangkan rombel ini tingkat ${rombel.kelas.tingkat}`);
      }
      if (mapel.program_keahlian && mapel.program_keahlian !== rombel.kelas.program_keahlian) {
        throw new UnprocessableEntityException(`Mapel ini untuk peminatan ${mapel.program_keahlian}, sedangkan rombel ini peminatan ${rombel.kelas.program_keahlian ?? 'umum'}`);
      }
      if (await tx.pengampuMapel.findFirst({ where: { ...dto }, select: { id: true } })) {
        throw new ConflictException('Guru sudah mengampu mapel ini di rombel tersebut');
      }
      // Satu mapel satu pengampu aktif per rombel dan semester: rapor menyimpan satu nilai akhir per siswa, mapel, dan semester,
      // jadi pengampu kedua akan menimpa nilai pengampu pertama dengan kosong saat dihitung (BUG-080).
      const lain = await tx.pengampuMapel.findFirst({
        where: { id_mata_pelajaran: dto.id_mata_pelajaran, id_rombel: dto.id_rombel, id_semester: dto.id_semester, is_active: true },
        select: { guru: { select: { nama_lengkap: true } } },
      });
      if (lain) throw new ConflictException(`Mapel ini sudah diampu ${lain.guru.nama_lengkap} di rombel dan semester ini; hapus pengampu lama lebih dulu`);
      return tx.pengampuMapel.create({ data: { ...dto }, include: sertakanPengampu });
    });
    return ok(kePengampu(row), 'Pengampu ditambahkan');
  }

  /**
   * Mengganti guru pengampu di tengah semester (BUG-079). Nilai tetap melekat pada pengampu (id_pengampu), jadi tidak ikut berpindah.
   * `jadwal_pelajaran.id_guru` diikutkan oleh trigger `trg_pengampu_guru_sinkron`; bentrok jam dengan guru baru ditolak 409 oleh database.
   */
  async gantiGuruPengampu(id: string, dto: UpdatePengampuDto, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      // Baris pengampu dikunci supaya dua penggantian serentak tidak saling menimpa.
      const [lama] = await tx.$queryRaw<{ id_guru: string; id_semester: string }[]>`SELECT id_guru, id_semester FROM pengampu_mapel WHERE id = ${id}::uuid FOR UPDATE`;
      if (!lama) throw new NotFoundException('Pengampu tidak ditemukan');
      if (lama.id_semester) await pastikanSemesterBelumLampau(tx, lama.id_semester);
      if (lama.id_guru === dto.id_guru) throw new ConflictException('Guru yang dipilih sama dengan guru pengampu saat ini');
      const guru = await tx.guru.findFirst({ where: { id: dto.id_guru, deleted_at: null }, select: { is_active: true } });
      if (!guru) throw new UnprocessableEntityException('Guru tidak ditemukan');
      if (!guru.is_active) throw new ConflictException('Guru sudah nonaktif');
      await tx.pengampuMapel.update({ where: { id }, data: { id_guru: dto.id_guru } });
      return tx.pengampuMapel.findUniqueOrThrow({ where: { id }, include: sertakanPengampu });
    });
    return ok(kePengampu(row), 'Guru pengampu diganti');
  }

  /** Pengampu yang sudah dipakai jadwal atau nilai ditolak 409 dengan jumlahnya, supaya admin tahu alasannya. */
  async hapusPengampu(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      const ada = await tx.pengampuMapel.findUnique({ where: { id }, select: { id: true, id_semester: true } });
      if (!ada) throw new NotFoundException('Pengampu tidak ditemukan');
      if (ada.id_semester) await pastikanSemesterBelumLampau(tx, ada.id_semester);
      const filterSem = ada.id_semester ? { id_semester: ada.id_semester } : {};
      const jadwal = await tx.jadwalPelajaran.count({ where: { id_pengampu: id, ...filterSem } });
      const nilai = await tx.penilaianSumatif.count({ where: { id_pengampu: id, ...filterSem } });
      if (jadwal || nilai) throw new ConflictException(`Pengampu masih dipakai ${jadwal} jadwal dan ${nilai} nilai sumatif`);
      await tx.pengampuMapel.delete({ where: { id } });
    });
    return ok(null, 'Pengampu dihapus');
  }
}
