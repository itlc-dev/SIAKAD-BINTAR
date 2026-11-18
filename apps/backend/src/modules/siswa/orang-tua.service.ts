import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { OrangTua } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreateOrangTuaDto, ListOrangTuaQueryDto, SetOrtuSiswaDto, UpdateOrangTuaDto } from './siswa.dto';
import { emailUbah } from './ubah-nilai';

type Baris = Prisma.OrangTuaGetPayload<object>;

/** NIK sengaja tidak dikembalikan: dienkripsi dan dikerjakan di F3-10 (`55_nik.sql`). */
const keOrangTua = (o: Baris): OrangTua => ({
  id: o.id,
  id_user: o.id_user,
  nama_lengkap: o.nama_lengkap,
  hubungan: o.hubungan,
  pekerjaan: o.pekerjaan,
  pendidikan_terakhir: o.pendidikan_terakhir,
  no_hp: o.no_hp,
  email: o.email,
  alamat: o.alamat,
  penghasilan_bulanan: o.penghasilan_bulanan === null ? null : Number(o.penghasilan_bulanan),
  created_at: o.created_at.toISOString(),
  updated_at: o.updated_at.toISOString(),
});

@Injectable()
export class OrangTuaService {
  constructor(private readonly tenant: TenantPrisma) {}

  async list(q: ListOrangTuaQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.OrangTuaWhereInput = q.q ? { nama_lengkap: { contains: q.q, mode: 'insensitive' } } : {};
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.orangTua.findMany({ where, orderBy: [{ nama_lengkap: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.orangTua.count({ where }),
    ]);
    return paged(rows.map(keOrangTua), page, limit, total);
  }

  /** Dibuat tanpa akun (`id_user` NULL). Akun orang tua dibuat lewat `bulk-generate` (USL-012, ditunda). */
  async buat(dto: CreateOrangTuaDto, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, (tx) =>
      tx.orangTua.create({
        data: {
          nama_lengkap: dto.nama_lengkap,
          hubungan: dto.hubungan ?? null,
          pekerjaan: dto.pekerjaan ?? null,
          pendidikan_terakhir: dto.pendidikan_terakhir ?? null,
          no_hp: dto.no_hp ?? null,
          email: dto.email?.toLowerCase() ?? null,
          alamat: dto.alamat ?? null,
          penghasilan_bulanan: dto.penghasilan_bulanan ?? null,
        },
      }));
    return ok(keOrangTua(row), 'Orang tua dibuat');
  }

  /**
   * PATCH /orang-tua/:id (USL-025, BUG-008). Hanya kolom yang dikirim yang berubah. Nama akun orang tua (bila kelak ada,
   * `id_user`) tidak disalin: akun `ortu.<NISN>` dibuat dan dikelola `bulk-generate` (Tahap 2, T2-06), bukan dari sini.
   */
  async ubah(id: string, dto: UpdateOrangTuaDto, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.orangTua.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Orang tua tidak ditemukan');
      return tx.orangTua.update({
        where: { id },
        data: {
          nama_lengkap: dto.nama_lengkap,
          hubungan: dto.hubungan,
          pekerjaan: dto.pekerjaan,
          pendidikan_terakhir: dto.pendidikan_terakhir,
          no_hp: dto.no_hp,
          email: emailUbah(dto.email),
          alamat: dto.alamat,
          penghasilan_bulanan: dto.penghasilan_bulanan,
        },
      });
    });
    return ok(keOrangTua(row), 'Orang tua diperbarui');
  }

  /**
   * Menggantikan seluruh daftar orang tua siswa. Aturan "satu wali utama per siswa" (`API_AND_DB_LOGIC.md` §1) tidak dijaga
   * database, jadi dijaga di sini: daftar berisi wajib punya tepat satu wali utama. Siswa dikunci `FOR UPDATE`.
   */
  async setUntukSiswa(idSiswa: string, dto: SetOrtuSiswaDto, aktor: Aktor) {
    const daftar = dto.orang_tua;
    const ids = daftar.map((o) => o.id_orang_tua);
    if (new Set(ids).size !== ids.length) throw new UnprocessableEntityException('Ada orang tua yang muncul lebih dari sekali');
    if (daftar.length && daftar.filter((o) => o.is_wali_utama).length !== 1) {
      throw new UnprocessableEntityException('Harus ada tepat satu wali utama');
    }
    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      const [s] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM siswa WHERE id = ${idSiswa}::uuid AND deleted_at IS NULL FOR UPDATE`;
      if (!s) throw new NotFoundException('Siswa tidak ditemukan');
      if (ids.length) {
        const ada = await tx.orangTua.count({ where: { id: { in: ids } } });
        if (ada !== ids.length) throw new UnprocessableEntityException(`${ids.length - ada} orang tua tidak ditemukan`);
      }
      const lama = await tx.siswaOrtu.findMany({ where: { id_siswa: idSiswa } });
      const dikenal = new Map(lama.map((o) => [o.id_orang_tua, o]));
      const lepas = lama.filter((o) => !ids.includes(o.id_orang_tua));
      if (lepas.length) await tx.siswaOrtu.deleteMany({ where: { id: { in: lepas.map((o) => o.id) } } });
      // Satu wali utama tidak dijaga indeks unik: lepas penanda lama sebelum memasang yang baru.
      await tx.siswaOrtu.updateMany({ where: { id_siswa: idSiswa, is_wali_utama: true }, data: { is_wali_utama: false } });
      for (const o of daftar) {
        const p = dikenal.get(o.id_orang_tua);
        if (p) {
          await tx.siswaOrtu.update({ where: { id: p.id }, data: { hubungan: o.hubungan ?? p.hubungan, is_wali_utama: o.is_wali_utama ?? false } });
        } else {
          await tx.siswaOrtu.create({ data: { id_siswa: idSiswa, id_orang_tua: o.id_orang_tua, hubungan: o.hubungan ?? null, is_wali_utama: o.is_wali_utama ?? false } });
        }
      }
      return { id_siswa: idSiswa, jumlah: daftar.length, dilepas: lepas.length };
    });
    return ok(hasil, 'Daftar orang tua siswa diperbarui');
  }
}
