import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { HasilPenempatan, Rombel } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreateRombelDto, ListRombelQueryDto, SetPenempatanDto, UpdateRombelDto } from './kelas.dto';

type Baris = Prisma.RombelGetPayload<{ include: { kelas: { select: { nama_kelas: true; tingkat: true } } } }>;
const sertakanKelas = { kelas: { select: { nama_kelas: true, tingkat: true } } } as const;

const keRombel = (r: Baris): Rombel => ({
  id: r.id,
  id_kelas: r.id_kelas,
  id_semester: r.id_semester,
  id_wali_kelas: r.id_wali_kelas,
  id_ruangan: r.id_ruangan,
  id_kurikulum: r.id_kurikulum,
  nama_rombel: r.nama_rombel,
  jumlah_siswa: r.jumlah_siswa,
  is_active: r.is_active,
  nama_kelas: r.kelas.nama_kelas,
  tingkat: r.kelas.tingkat,
  created_at: r.created_at.toISOString(),
  updated_at: r.updated_at.toISOString(),
});

@Injectable()
export class RombelService {
  constructor(private readonly tenant: TenantPrisma) {}

  /**
   * AJ dan SUPER_ADMIN melihat semua rombel. GURU dan WALI_KELAS hanya rombel yang mereka walikan atau ajar
   * (`API_AND_DB_LOGIC.md` §1: "GM, WLK (GET)"). Pencocokan lewat `guru.id_user`.
   */
  async list(q: ListRombelQueryDto, user: AuthUser) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const semua = hasRole(user, ['SUPER_ADMIN', 'ADMIN_JENJANG'], this.tenant.jenjang);
    const where: Prisma.RombelWhereInput = {
      ...(q.id_semester ? { id_semester: q.id_semester } : {}),
      ...(q.id_kelas ? { id_kelas: q.id_kelas } : {}),
      ...(q.id_wali_kelas ? { id_wali_kelas: q.id_wali_kelas } : {}),
      ...(semua ? {} : {
        OR: [{ wali_kelas: { id_user: user.sub } }, { pengampu_mapel: { some: { guru: { id_user: user.sub } } } }],
      }),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.rombel.findMany({ where, include: sertakanKelas, orderBy: [{ nama_rombel: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.rombel.count({ where }),
    ]);
    return paged(rows.map(keRombel), page, limit, total);
  }

  /** `id_kurikulum` diisi trigger `trg_rombel_kurikulum_default` dari `kurikulum_berlaku`; bila belum diatur, database menjawab 422 (BT422). */
  async buat(dto: CreateRombelDto, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const kelas = await tx.kelas.findUnique({ where: { id: dto.id_kelas }, select: { is_active: true } });
      if (!kelas) throw new UnprocessableEntityException('Kelas tidak ditemukan');
      if (!kelas.is_active) throw new ConflictException('Kelas sudah nonaktif');
      if (!(await tx.semester.findUnique({ where: { id: dto.id_semester }, select: { id: true } }))) {
        throw new UnprocessableEntityException('Semester tidak ditemukan');
      }
      if (dto.id_wali_kelas) await this.pastikanGuru(tx, dto.id_wali_kelas);
      if (dto.id_ruangan) await this.pastikanRuangan(tx, dto.id_ruangan);
      if (await tx.rombel.findFirst({ where: { id_kelas: dto.id_kelas, id_semester: dto.id_semester, nama_rombel: dto.nama_rombel }, select: { id: true } })) {
        throw new ConflictException('Rombel dengan nama itu sudah ada pada kelas dan semester ini');
      }
      return tx.rombel.create({
        data: {
          id_kelas: dto.id_kelas,
          id_semester: dto.id_semester,
          id_wali_kelas: dto.id_wali_kelas ?? null,
          id_ruangan: dto.id_ruangan ?? null,
          nama_rombel: dto.nama_rombel,
        },
        include: sertakanKelas,
      });
    });
    return ok(keRombel(row), 'Rombel dibuat');
  }

  async ubah(id: string, dto: UpdateRombelDto, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.rombel.findUnique({ where: { id } });
      if (!lama) throw new NotFoundException('Rombel tidak ditemukan');
      if (dto.id_wali_kelas) await this.pastikanGuru(tx, dto.id_wali_kelas);
      if (dto.id_ruangan) await this.pastikanRuangan(tx, dto.id_ruangan);
      if (dto.nama_rombel && dto.nama_rombel !== lama.nama_rombel
        && (await tx.rombel.findFirst({
          where: { id_kelas: lama.id_kelas, id_semester: lama.id_semester, nama_rombel: dto.nama_rombel, id: { not: id } },
          select: { id: true },
        }))) {
        throw new ConflictException('Rombel dengan nama itu sudah ada pada kelas dan semester ini');
      }
      return tx.rombel.update({
        where: { id },
        data: { nama_rombel: dto.nama_rombel, id_wali_kelas: dto.id_wali_kelas, id_ruangan: dto.id_ruangan, is_active: dto.is_active },
        include: sertakanKelas,
      });
    });
    return ok(keRombel(row), 'Rombel diperbarui');
  }

  /**
   * Menggantikan seluruh siswa AKTIF di rombel: yang tidak ada di daftar dihapus dari rombel ini, yang baru ditambah, nomor
   * urut yang berubah diperbarui. Satu transaksi dengan rombel dikunci (`FOR UPDATE`), jadi dua operator tidak saling menimpa.
   * Tolak bila melebihi `kelas.kapasitas`, bila siswa tidak aktif atau tidak ada, atau sudah AKTIF di rombel lain pada semester yang sama.
   */
  async setSiswa(id: string, dto: SetPenempatanDto, aktor: Aktor) {
    const daftar = dto.siswa;
    const ids = daftar.map((s) => s.id_siswa);
    if (new Set(ids).size !== ids.length) throw new UnprocessableEntityException('Ada siswa yang muncul lebih dari sekali');
    const urut = daftar.map((s) => s.nomor_urut).filter((n): n is number => n !== undefined);
    if (new Set(urut).size !== urut.length) throw new UnprocessableEntityException('Nomor urut ganda');

    const hasil = await this.tenant.transaksi(aktor, async (tx): Promise<HasilPenempatan> => {
      const [r] = await tx.$queryRaw<{ id_kelas: string; id_semester: string }[]>`
        SELECT id_kelas, id_semester FROM rombel WHERE id = ${id}::uuid FOR UPDATE`;
      if (!r) throw new NotFoundException('Rombel tidak ditemukan');
      const kelas = await tx.kelas.findUniqueOrThrow({ where: { id: r.id_kelas }, select: { kapasitas: true } });
      if (kelas.kapasitas !== null && daftar.length > kelas.kapasitas) {
        throw new ConflictException(`Jumlah siswa (${daftar.length}) melebihi kapasitas kelas (${kelas.kapasitas})`);
      }

      if (ids.length) {
        const siswa = await tx.siswa.findMany({ where: { id: { in: ids }, deleted_at: null }, select: { id: true, status_siswa: true } });
        const ketemu = new Map(siswa.map((s) => [s.id, s.status_siswa]));
        const hilang = ids.filter((i) => !ketemu.has(i));
        if (hilang.length) throw new UnprocessableEntityException(`${hilang.length} siswa tidak ditemukan`);
        const takAktif = ids.filter((i) => ketemu.get(i) !== 'AKTIF');
        if (takAktif.length) throw new UnprocessableEntityException(`${takAktif.length} siswa berstatus tidak aktif`);
        const bentrok = await tx.penempatanSiswa.count({
          where: { id_siswa: { in: ids }, status: 'AKTIF', id_rombel: { not: id }, rombel: { id_semester: r.id_semester } },
        });
        if (bentrok) throw new ConflictException(`${bentrok} siswa sudah ditempatkan di rombel lain pada semester ini`);
      }

      const ada = await tx.penempatanSiswa.findMany({ where: { id_rombel: id } });
      const dikenal = new Map(ada.map((p) => [p.id_siswa, p]));
      const keluar = ada.filter((p) => p.status === 'AKTIF' && !ids.includes(p.id_siswa));
      if (keluar.length) await tx.penempatanSiswa.deleteMany({ where: { id: { in: keluar.map((p) => p.id) } } });

      const baru = daftar.filter((s) => !dikenal.has(s.id_siswa));
      if (baru.length) {
        await tx.penempatanSiswa.createMany({
          data: baru.map((s) => ({ id_siswa: s.id_siswa, id_rombel: id, nomor_urut: s.nomor_urut ?? null, status: 'AKTIF' })),
        });
      }
      let diubah = 0;
      for (const s of daftar) {
        const p = dikenal.get(s.id_siswa);
        if (!p) continue;
        const urutBaru = s.nomor_urut ?? p.nomor_urut;
        if (p.status !== 'AKTIF' || p.nomor_urut !== urutBaru) {
          await tx.penempatanSiswa.update({ where: { id: p.id }, data: { status: 'AKTIF', nomor_urut: urutBaru } });
          diubah++;
        }
      }

      const jumlah = await tx.penempatanSiswa.count({ where: { id_rombel: id, status: 'AKTIF' } });
      await tx.rombel.update({ where: { id }, data: { jumlah_siswa: jumlah } });
      return { id_rombel: id, jumlah_siswa: jumlah, ditambah: baru.length, diubah, dikeluarkan: keluar.length };
    });
    return ok(hasil, 'Daftar siswa rombel diperbarui');
  }

  private async pastikanGuru(tx: Prisma.TransactionClient, id: string) {
    const g = await tx.guru.findFirst({ where: { id, deleted_at: null }, select: { is_active: true } });
    if (!g) throw new UnprocessableEntityException('Guru tidak ditemukan');
    if (!g.is_active) throw new ConflictException('Guru sudah nonaktif');
  }

  private async pastikanRuangan(tx: Prisma.TransactionClient, id: string) {
    if (!(await tx.ruangan.findUnique({ where: { id }, select: { id: true } }))) {
      throw new UnprocessableEntityException('Ruangan tidak ditemukan');
    }
  }
}
