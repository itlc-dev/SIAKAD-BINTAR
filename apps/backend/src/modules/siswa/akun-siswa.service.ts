import { ConflictException, Injectable, InternalServerErrorException, Optional } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import type { Prisma } from '../../generated/jenjang';
import { StatusAkunService } from '../auth/status-akun.service';

type Tx = Prisma.TransactionClient;

/**
 * Akun siswa di `schema_yayasan`, ditulis dari dalam transaksi client jenjang dengan raw SQL (CLAUDE.md §2.4: dua client tidak
 * bisa berbagi transaksi). Nilai selalu parameter (tagged template). Akun dibuat TANPA kata sandi: sandi awal dan aktivasi
 * ditunda di USL-012, jadi akun ini belum bisa login sampai tugas itu dikerjakan.
 */
@Injectable()
export class AkunSiswaService {
  constructor(@Optional() private readonly statusAkun?: StatusAkunService) {}
  /** Username = NISN (USL-010). Akun jenjang lain dengan NISN sama menolak sementara: pakai ulang akun menunggu USL-012. */
  async buat(tx: Tx, p: { jenjang: Jenjang; nisn: string; nama_lengkap: string; no_hp?: string; email?: string }): Promise<string> {
    const email = p.email?.trim().toLowerCase() || null;
    const adaUsername = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM schema_yayasan.users WHERE username = ${p.nisn} AND deleted_at IS NULL LIMIT 1`;
    if (adaUsername.length) {
      throw new ConflictException('NISN sudah memiliki akun (mungkin siswa di jenjang lain). Memakai ulang akun antar-jenjang menunggu USL-012');
    }
    if (email) {
      const adaEmail = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM schema_yayasan.users WHERE email = ${email} AND deleted_at IS NULL LIMIT 1`;
      if (adaEmail.length) throw new ConflictException('Email sudah dipakai akun lain');
    }
    const [u] = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO schema_yayasan.users (username, email, nama_lengkap, no_hp, auth_provider, is_active)
      VALUES (${p.nisn}, ${email}, ${p.nama_lengkap}, ${p.no_hp ?? null}, 'LOCAL', true)
      RETURNING id`;
    if (!u) throw new InternalServerErrorException('Akun siswa gagal dibuat');
    const role = await tx.$executeRaw`
      INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
      SELECT ${u.id}::uuid, r.id, un.id
      FROM schema_yayasan.roles r JOIN schema_yayasan.unit_jenjang un ON un.kode_jenjang = ${p.jenjang}
      WHERE r.nama_role = 'SISWA'`;
    if (role !== 1) throw new InternalServerErrorException(`Role SISWA atau unit ${p.jenjang} belum ada di schema_yayasan`);
    await tx.$executeRaw`
      INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
      SELECT ${u.id}::uuid, un.id, true FROM schema_yayasan.unit_jenjang un WHERE un.kode_jenjang = ${p.jenjang}`;
    return u.id;
  }

  /** Menyalin biodata ke akun. Hanya kolom yang diisi yang berubah. */
  /**
   * Menyalin profil ke akun. `undefined` = tidak berubah, `null` = dikosongkan (email dan no HP; BUG-036: sebelumnya COALESCE membuat
   * `null` sama dengan "tidak berubah", jadi mengosongkan email di form tampak berhasil tetapi nilai lama kembali). Nama tidak pernah
   * dikosongkan: DTO menolak `null` untuk nama (BUG-037).
   */
  async ubahProfil(tx: Tx, idUser: string, p: { nama_lengkap?: string; email?: string | null; no_hp?: string | null }): Promise<void> {
    const email = p.email?.trim().toLowerCase();
    if (email) {
      const ada = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM schema_yayasan.users WHERE email = ${email} AND deleted_at IS NULL AND id <> ${idUser}::uuid LIMIT 1`;
      if (ada.length) throw new ConflictException('Email sudah dipakai akun lain');
    }
    await tx.$executeRaw`
      UPDATE schema_yayasan.users
      SET nama_lengkap = COALESCE(${p.nama_lengkap ?? null}, nama_lengkap),
          email = CASE WHEN ${p.email === null}::boolean THEN NULL ELSE COALESCE(${email ?? null}, email) END,
          no_hp = CASE WHEN ${p.no_hp === null}::boolean THEN NULL ELSE COALESCE(${p.no_hp ?? null}, no_hp) END,
          updated_at = now()
      WHERE id = ${idUser}::uuid AND deleted_at IS NULL`;
  }

  /**
   * Mencabut hak siswa di jenjang ini: role SISWA dan akses jenjang, semua sesi, lalu akun di-soft-delete bila tidak ada hak
   * lain (username dibebaskan, KEP-04). Dipanggil saat siswa dihapus.
   */
  async cabut(tx: Tx, idUser: string, jenjang: Jenjang): Promise<void> {
    await tx.$executeRaw`
      DELETE FROM schema_yayasan.user_roles ur
      USING schema_yayasan.roles r, schema_yayasan.unit_jenjang un
      WHERE ur.id_user = ${idUser}::uuid AND r.id = ur.id_role AND r.nama_role = 'SISWA'
        AND un.id = ur.id_unit_jenjang AND un.kode_jenjang = ${jenjang}`;
    await tx.$executeRaw`
      DELETE FROM schema_yayasan.user_jenjang_access a
      USING schema_yayasan.unit_jenjang un
      WHERE a.id_user = ${idUser}::uuid AND un.id = a.id_unit_jenjang AND un.kode_jenjang = ${jenjang}
        AND NOT EXISTS (SELECT 1 FROM schema_yayasan.user_roles ur WHERE ur.id_user = a.id_user AND ur.id_unit_jenjang = a.id_unit_jenjang)`;
    await tx.$executeRaw`
      UPDATE schema_yayasan.refresh_tokens SET is_revoked = true WHERE id_user = ${idUser}::uuid AND is_revoked = false`;
    await tx.$executeRaw`
      UPDATE schema_yayasan.users SET deleted_at = now(), is_active = false, updated_at = now()
      WHERE id = ${idUser}::uuid AND deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM schema_yayasan.user_jenjang_access WHERE id_user = ${idUser}::uuid)
        AND NOT EXISTS (SELECT 1 FROM schema_yayasan.user_roles WHERE id_user = ${idUser}::uuid)`;
    this.statusAkun?.lupakan(idUser);
  }
}
