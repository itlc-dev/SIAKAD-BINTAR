import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { BacaNikOrangTuaResult, OrangTua, OrangTuaAnak, SimpanNikOrangTuaResult } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { kunciNik, samarkanNik } from '../../common/nik';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreateOrangTuaDto, ListOrangTuaQueryDto, SetOrtuSiswaDto, SimpanNikOrangTuaDto, UpdateOrangTuaDto } from './siswa.dto';
import { emailUbah } from './ubah-nilai';

type Baris = Prisma.OrangTuaGetPayload<object>;

/** Hubungan yang hanya boleh satu per siswa (BUG-034). WALI boleh lebih dari satu. */
const HUBUNGAN_TUNGGAL = ['AYAH', 'IBU'];

const sertakanAnak = {
  siswa_ortu: {
    where: { siswa: { deleted_at: null } },
    select: { siswa: { select: { id: true, nama_lengkap: true, nis: true } } },
    orderBy: { created_at: 'asc' as const },
  },
} satisfies Prisma.OrangTuaInclude;

/** NIK tidak pernah dikembalikan sebagai plain/chipertext di daftar; hanya penanda boolean `ada_nik` (F3-10, `55_nik.sql`). */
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
  ada_nik: o.nik_enc != null,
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
      db.orangTua.findMany({ where, include: sertakanAnak, orderBy: [{ nama_lengkap: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.orangTua.count({ where }),
    ]);
    return paged(rows.map((o) => ({
      ...keOrangTua(o),
      anak: o.siswa_ortu.map((x): OrangTuaAnak => ({ id_siswa: x.siswa.id, nama_lengkap: x.siswa.nama_lengkap, nis: x.siswa.nis })),
    })), page, limit, total);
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
      const lama = await tx.orangTua.findUnique({ where: { id }, select: { id: true, hubungan: true } });
      if (!lama) throw new NotFoundException('Orang tua tidak ditemukan');
      // Hubungan diubah di sini saja (sumber kebenaran, BUG-034). Anak yang sudah punya AYAH/IBU lain menolak perubahan (409).
      if (dto.hubungan !== undefined && dto.hubungan !== lama.hubungan) {
        if (dto.hubungan && HUBUNGAN_TUNGGAL.includes(dto.hubungan)) {
          const bentrok = await tx.siswaOrtu.findMany({
            where: {
              id_orang_tua: { not: id },
              orang_tua: { hubungan: dto.hubungan },
              siswa: { deleted_at: null, siswa_ortu: { some: { id_orang_tua: id } } },
            },
            select: { siswa: { select: { nama_lengkap: true } } },
            take: 3,
          });
          if (bentrok.length) {
            throw new ConflictException(`${bentrok.map((b) => b.siswa.nama_lengkap).join(', ')} sudah punya ${dto.hubungan} lain. Satu siswa hanya boleh punya satu ${dto.hubungan}`);
          }
        }
        await tx.siswaOrtu.updateMany({ where: { id_orang_tua: id }, data: { hubungan: dto.hubungan ?? null } });
      }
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
    // Hubungan tidak diubah dari detail siswa (BUG-034): yang dikirim harus sama dengan data orang tua, atau tidak dikirim.
    if (daftar.length && daftar.filter((o) => o.is_wali_utama).length !== 1) {
      throw new UnprocessableEntityException('Harus ada tepat satu wali utama');
    }
    const hasil = await this.tenant.transaksi(aktor, async (tx) => {
      const [s] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM siswa WHERE id = ${idSiswa}::uuid AND deleted_at IS NULL FOR UPDATE`;
      if (!s) throw new NotFoundException('Siswa tidak ditemukan');
      const ortu = ids.length ? await tx.orangTua.findMany({ where: { id: { in: ids } }, select: { id: true, nama_lengkap: true, hubungan: true } }) : [];
      if (ortu.length !== ids.length) throw new UnprocessableEntityException(`${ids.length - ortu.length} orang tua tidak ditemukan`);
      const hubunganOrtu = new Map(ortu.map((o) => [o.id, o.hubungan]));
      const beda = daftar.find((o) => o.hubungan !== undefined && o.hubungan !== null && o.hubungan !== hubunganOrtu.get(o.id_orang_tua));
      if (beda) {
        throw new UnprocessableEntityException('Hubungan orang tua diubah di halaman Orang Tua/Wali, bukan dari detail siswa');
      }
      for (const h of HUBUNGAN_TUNGGAL) {
        const sama = ortu.filter((o) => o.hubungan === h);
        if (sama.length > 1) {
          throw new UnprocessableEntityException(`Satu siswa hanya boleh punya satu ${h} (${sama.map((o) => o.nama_lengkap).join(', ')})`);
        }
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
          await tx.siswaOrtu.update({ where: { id: p.id }, data: { hubungan: hubunganOrtu.get(o.id_orang_tua) ?? null, is_wali_utama: o.is_wali_utama ?? false } });
        } else {
          await tx.siswaOrtu.create({ data: { id_siswa: idSiswa, id_orang_tua: o.id_orang_tua, hubungan: hubunganOrtu.get(o.id_orang_tua) ?? null, is_wali_utama: o.is_wali_utama ?? false } });
        }
      }
      return { id_siswa: idSiswa, jumlah: daftar.length, dilepas: lepas.length };
    });
    return ok(hasil, 'Daftar orang tua siswa diperbarui');
  }

  /** Menyimpan/mengganti NIK terenkripsi AES-256 + HMAC lewat `sp_simpan_nik_ortu` (`55_nik.sql`). Kunci tidak pernah masuk audit. */
  async simpanNik(id: string, dto: SimpanNikOrangTuaDto, aktor: Aktor) {
    const kunci = kunciNik();
    await this.tenant.transaksi(aktor, (tx) =>
      tx.$executeRaw`SELECT sp_simpan_nik_ortu(${id}::uuid, ${dto.nik}::text, ${kunci.enkripsi}::text, ${kunci.hmac}::text)`,
    );
    const data: SimpanNikOrangTuaResult = {
      id,
      ada_nik: true,
      nik_tersamar: samarkanNik(dto.nik),
    };
    return ok(data, 'NIK orang tua disimpan');
  }

  /** Membaca NIK asli lewat `fn_baca_nik_ortu` (`55_nik.sql`) disertai pencatatan otomatis `BACA_NIK` di `audit_log`. */
  async bacaNik(id: string, aktor: Aktor) {
    const kunci = kunciNik();
    const [baris] = await this.tenant.transaksi(aktor, (tx) =>
      tx.$queryRaw<{ nik: string | null }[]>`SELECT fn_baca_nik_ortu(${id}::uuid, ${kunci.enkripsi}::text) AS nik`,
    );
    const data: BacaNikOrangTuaResult = {
      id,
      nik: baris?.nik ?? null,
    };
    return ok(data);
  }
}
