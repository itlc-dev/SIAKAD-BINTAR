import { BadRequestException, ConflictException, Injectable, InternalServerErrorException, NotFoundException, Optional, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import type { Prisma } from '../../generated/jenjang';
import { PasswordService } from '../auth/password.service';
import { StatusAkunService } from '../auth/status-akun.service';
import { POLA_USERNAME, pilihUsername, usernameDariEmail } from '../user/username';

type Tx = Prisma.TransactionClient;

/** Role yang ikut dicabut dari akun saat guru dihapus: WALI_KELAS diturunkan dari penugasan guru. */
export const ROLE_TURUNAN_GURU: Role[] = ['GURU', 'WALI_KELAS'];

export const PESAN_AKUN_BENTROK = 'Username atau email sudah dipakai';

/** Pelanggaran unique index (SQLSTATE 23505) dari raw SQL muncul sebagai P2010; dari model Prisma sebagai P2002. */
export function bentrokUnik(e: unknown): boolean {
  const x = e as { code?: string; meta?: { code?: string } };
  return x?.code === 'P2002' || (x?.code === 'P2010' && x.meta?.code === '23505');
}

export interface AkunBaru {
  jenjang: Jenjang;
  role: Role;
  /** Boleh kosong bila `email` ada. */
  username?: string;
  email?: string;
  password_hash: string;
  nama_lengkap: string;
  no_hp?: string | null;
}

/**
 * Menulis akun di schema_yayasan dari dalam transaksi client jenjang (CLAUDE.md §2.4: dua client tidak bisa berbagi
 * transaksi, jadi tulis atomik yayasan + jenjang memakai raw SQL `schema_yayasan.<tabel>` pada client jenjang).
 * Semua method menerima `tx` dari `TenantPrisma.transaksi(aktor, ...)`. Kolom dan nilai selalu parameter (tagged template).
 */
@Injectable()
export class AkunPegawaiService {
  constructor(
    private readonly password: PasswordService,
    @Optional() private readonly statusAkun?: StatusAkunService,
  ) {}

  hash(plain: string): Promise<string> {
    return this.password.hash(plain);
  }

  /** Membuat user + role + akses jenjang. Mengembalikan id dan username akhir. */
  async buat(tx: Tx, p: AkunBaru): Promise<{ id_user: string; username: string }> {
    const email = p.email?.trim().toLowerCase() || null;
    if (email) await this.pastikanEmailBebas(tx, email, null);
    const username = await this.tentukanUsername(tx, p.username, email);

    const [u] = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO schema_yayasan.users (username, email, password_hash, nama_lengkap, no_hp, auth_provider, is_active)
      VALUES (${username}, ${email}, ${p.password_hash}, ${p.nama_lengkap}, ${p.no_hp ?? null}, 'LOCAL', true)
      RETURNING id`;
    if (!u) throw new InternalServerErrorException('Akun gagal dibuat');
    await this.beriRole(tx, u.id, p.role, p.jenjang);
    const akses = await tx.$executeRaw`
      INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
      SELECT ${u.id}::uuid, un.id, true FROM schema_yayasan.unit_jenjang un WHERE un.kode_jenjang = ${p.jenjang}`;
    if (akses !== 1) throw new InternalServerErrorException(`Unit jenjang ${p.jenjang} belum ada di schema_yayasan`);
    return { id_user: u.id, username };
  }

  /**
   * BUG-094: menautkan akun yang sudah ada ke jenjang ini (role + akses jenjang), tanpa membuat akun baru. Akun harus aktif dan sudah
   * menjadi pegawai guru (role GURU, WALI_KELAS, atau GURU_BK) di jenjang lain; selain itu buat akun baru lewat `POST /guru`.
   */
  async tautkan(tx: Tx, p: { jenjang: Jenjang; role: Role; username?: string; email?: string }): Promise<{ id_user: string; username: string; nama_lengkap: string; no_hp: string | null; email: string | null }> {
    const username = p.username?.trim().toLowerCase() || null;
    const email = p.email?.trim().toLowerCase() || null;
    if (!username && !email) throw new BadRequestException('Isi username atau email akun yang akan ditautkan');
    const [u] = await tx.$queryRaw<{ id: string; username: string; nama_lengkap: string; no_hp: string | null; email: string | null; is_active: boolean }[]>`
      SELECT id, username, nama_lengkap, no_hp, email, is_active FROM schema_yayasan.users
      WHERE deleted_at IS NULL AND ((${username}::text IS NOT NULL AND username = ${username}) OR (${email}::text IS NOT NULL AND lower(email) = ${email}))
      LIMIT 2`;
    if (!u) throw new NotFoundException('Akun tidak ditemukan');
    if (!u.is_active) throw new ConflictException('Akun ini nonaktif; aktifkan dulu sebelum ditautkan');
    const [pegawai] = await tx.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM schema_yayasan.user_roles ur
      JOIN schema_yayasan.roles r ON r.id = ur.id_role
      WHERE ur.id_user = ${u.id}::uuid AND r.nama_role IN ('GURU', 'WALI_KELAS', 'GURU_BK')`;
    if (!pegawai || pegawai.n === 0) {
      throw new UnprocessableEntityException('Akun ini belum menjadi guru di jenjang mana pun. Buat akun guru baru lewat Tambah Guru');
    }
    await this.beriRole(tx, u.id, p.role, p.jenjang);
    // Akses jenjang: bukan jenjang utama (jenjang asal tetap utama).
    await tx.$executeRaw`
      INSERT INTO schema_yayasan.user_jenjang_access (id_user, id_unit_jenjang, is_primary)
      SELECT ${u.id}::uuid, un.id, false FROM schema_yayasan.unit_jenjang un WHERE un.kode_jenjang = ${p.jenjang}
      ON CONFLICT (id_user, id_unit_jenjang) DO NOTHING`;
    return { id_user: u.id, username: u.username, nama_lengkap: u.nama_lengkap, no_hp: u.no_hp, email: u.email };
  }

  async beriRole(tx: Tx, idUser: string, role: Role, jenjang: Jenjang): Promise<void> {
    const n = await tx.$executeRaw`
      INSERT INTO schema_yayasan.user_roles (id_user, id_role, id_unit_jenjang)
      SELECT ${idUser}::uuid, r.id, un.id
      FROM schema_yayasan.roles r JOIN schema_yayasan.unit_jenjang un ON un.kode_jenjang = ${jenjang}
      WHERE r.nama_role = ${role}
      ON CONFLICT (id_user, id_role, id_unit_jenjang) DO NOTHING`;
    // 0 baris = role atau unit tidak ada ATAU sudah dimiliki. Yang kedua wajar, yang pertama kesalahan data referensi.
    if (n === 0) {
      const [ada] = await tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM schema_yayasan.user_roles ur
        JOIN schema_yayasan.roles r ON r.id = ur.id_role
        JOIN schema_yayasan.unit_jenjang un ON un.id = ur.id_unit_jenjang
        WHERE ur.id_user = ${idUser}::uuid AND r.nama_role = ${role} AND un.kode_jenjang = ${jenjang}`;
      if (!ada || ada.n === 0) throw new InternalServerErrorException(`Role ${role} atau unit ${jenjang} belum ada di schema_yayasan`);
    }
  }

  /** Menyalin profil ke akun. Hanya kolom yang diisi yang berubah. */
  /**
   * Menyalin profil ke akun. `undefined` = tidak berubah, `null` = dikosongkan (email dan no HP; BUG-036: sebelumnya COALESCE membuat
   * `null` sama dengan "tidak berubah", jadi mengosongkan email di form tampak berhasil tetapi nilai lama kembali). Nama tidak pernah
   * dikosongkan: DTO menolak `null` untuk nama (BUG-037).
   */
  async ubahProfil(tx: Tx, idUser: string, p: { nama_lengkap?: string; email?: string | null; no_hp?: string | null }): Promise<void> {
    const email = p.email?.trim().toLowerCase();
    if (email) await this.pastikanEmailBebas(tx, email, idUser);
    await tx.$executeRaw`
      UPDATE schema_yayasan.users
      SET nama_lengkap = COALESCE(${p.nama_lengkap ?? null}, nama_lengkap),
          email = CASE WHEN ${p.email === null}::boolean THEN NULL ELSE COALESCE(${email ?? null}, email) END,
          no_hp = CASE WHEN ${p.no_hp === null}::boolean THEN NULL ELSE COALESCE(${p.no_hp ?? null}, no_hp) END,
          updated_at = now()
      WHERE id = ${idUser}::uuid AND deleted_at IS NULL`;
  }

  /** Mengganti satu role dengan role lain di jenjang yang sama (mis. STAF_TU menjadi KASIR). */
  async gantiRole(tx: Tx, idUser: string, dari: Role, ke: Role, jenjang: Jenjang): Promise<void> {
    if (dari === ke) return;
    await this.beriRole(tx, idUser, ke, jenjang);
    await this.cabutRole(tx, idUser, [dari], jenjang);
    await this.cabutSesi(tx, idUser);
  }

  /**
   * Mencabut hak seseorang di satu jenjang: role yang diberikan modul ini, lalu akses jenjang bila tak ada role lain di
   * sana. Bila orang itu tidak punya akses atau role apa pun lagi, akunnya di-soft-delete (username dibebaskan, KEP-04).
   * Sesi selalu dicabut supaya token yang beredar tidak bisa di-refresh dengan role lama.
   */
  async cabut(tx: Tx, idUser: string, roles: Role[], jenjang: Jenjang): Promise<void> {
    await this.cabutRole(tx, idUser, roles, jenjang);
    await tx.$executeRaw`
      DELETE FROM schema_yayasan.user_jenjang_access a
      USING schema_yayasan.unit_jenjang un
      WHERE a.id_user = ${idUser}::uuid AND un.id = a.id_unit_jenjang AND un.kode_jenjang = ${jenjang}
        AND NOT EXISTS (SELECT 1 FROM schema_yayasan.user_roles ur WHERE ur.id_user = a.id_user AND ur.id_unit_jenjang = a.id_unit_jenjang)`;
    // Satu jenjang utama per user (ux_user_jenjang_access_primary): jika yang utama baru hilang, angkat satu yang tersisa.
    await tx.$executeRaw`
      UPDATE schema_yayasan.user_jenjang_access SET is_primary = true
      WHERE id = (SELECT id FROM schema_yayasan.user_jenjang_access WHERE id_user = ${idUser}::uuid ORDER BY created_at LIMIT 1)
        AND NOT EXISTS (SELECT 1 FROM schema_yayasan.user_jenjang_access WHERE id_user = ${idUser}::uuid AND is_primary)`;
    await this.cabutSesi(tx, idUser);
    await tx.$executeRaw`
      UPDATE schema_yayasan.users SET deleted_at = now(), is_active = false, updated_at = now()
      WHERE id = ${idUser}::uuid AND deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM schema_yayasan.user_jenjang_access WHERE id_user = ${idUser}::uuid)
        AND NOT EXISTS (SELECT 1 FROM schema_yayasan.user_roles WHERE id_user = ${idUser}::uuid)`;
  }

  /**
   * Menghentikan pegawai tanpa menghapus akunnya (BUG-101): role dari modul ini di jenjang itu dan semua sesi login dicabut.
   * Bila akun tidak punya role lain dan tidak terdaftar di jenjang lain, akunnya ikut dinonaktifkan (`users.is_active`) supaya
   * tidak bisa login dan token akses yang beredar ditolak penjaga request dalam hitungan detik; akun yang masih dipakai di tempat
   * lain hanya kehilangan role di sini. Akun, akses jenjang, dan username tetap ada agar bisa dipulihkan. Yang dilakukan dicatat di
   * audit_log (aksi NONAKTIFKAN_PEGAWAI, tidak bisa diubah aplikasi) sebagai sumber pemulihan, tanpa kolom baru.
   */
  async hentikan(tx: Tx, p: { aktorId: string; tabel: 'guru' | 'staf'; idProfil: string; idUser: string; roles: readonly Role[]; jenjang: Jenjang }): Promise<{ roles: Role[]; akunDinonaktifkan: boolean }> {
    const roles = [...p.roles];
    const ada = await tx.$queryRaw<{ nama_role: string }[]>`
      SELECT r.nama_role FROM schema_yayasan.user_roles ur
      JOIN schema_yayasan.roles r ON r.id = ur.id_role
      JOIN schema_yayasan.unit_jenjang un ON un.id = ur.id_unit_jenjang
      WHERE ur.id_user = ${p.idUser}::uuid AND un.kode_jenjang = ${p.jenjang} AND r.nama_role = ANY(${roles}::text[])`;
    const dicabut = ada.map((r) => r.nama_role as Role);
    await this.cabutRole(tx, p.idUser, roles, p.jenjang);
    await this.cabutSesi(tx, p.idUser);
    // Hanya akun yang aktif dan tidak punya hak lain: pemblokiran akun oleh admin (user management) tidak pernah kita ubah.
    const diblokir = await tx.$executeRaw`
      UPDATE schema_yayasan.users u SET is_active = false, updated_at = now()
      WHERE u.id = ${p.idUser}::uuid AND u.is_active AND u.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM schema_yayasan.user_roles ur WHERE ur.id_user = u.id)
        AND NOT EXISTS (SELECT 1 FROM schema_yayasan.user_jenjang_access a JOIN schema_yayasan.unit_jenjang un ON un.id = a.id_unit_jenjang
                        WHERE a.id_user = u.id AND un.kode_jenjang <> ${p.jenjang})`;
    const akunDinonaktifkan = diblokir === 1;
    await tx.$executeRaw`
      INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, id_record_target, data_sebelum, ip_address)
      VALUES (${p.aktorId}::uuid, 'NONAKTIFKAN_PEGAWAI', current_schema(), ${p.tabel}, ${p.idProfil}::uuid,
              ${JSON.stringify({ id_user: p.idUser, roles: dicabut, akun_dinonaktifkan: akunDinonaktifkan })}::jsonb, NULLIF(current_setting('app.actor_ip', true), ''))`;
    return { roles: dicabut, akunDinonaktifkan };
  }

  /**
   * Jejak penonaktifan terakhir profil itu (dari audit_log): role yang dicabut, terbatas pada `boleh`, dan apakah akunnya ikut
   * dinonaktifkan. Tanpa jejak: tidak ada role dan akun tidak diubah (pemanggil memakai role cadangan).
   */
  async jejakNonaktif(tx: Tx, tabel: 'guru' | 'staf', idProfil: string, boleh: readonly Role[]): Promise<{ roles: Role[]; akunDinonaktifkan: boolean }> {
    const [baris] = await tx.$queryRaw<{ data: unknown }[]>`
      SELECT data_sebelum AS data FROM schema_yayasan.audit_log
      WHERE aksi = 'NONAKTIFKAN_PEGAWAI' AND modul = current_schema() AND tabel_target = ${tabel} AND id_record_target = ${idProfil}::uuid
      ORDER BY created_at DESC LIMIT 1`;
    const data = baris?.data as { roles?: unknown; akun_dinonaktifkan?: unknown } | null | undefined;
    const roles = Array.isArray(data?.roles)
      ? data.roles.filter((r): r is Role => typeof r === 'string' && (boleh as readonly string[]).includes(r))
      : [];
    return { roles, akunDinonaktifkan: data?.akun_dinonaktifkan === true };
  }

  /**
   * Memberi kembali role di satu jenjang (idempoten) dan, bila penonaktifan tadi ikut menonaktifkan akunnya, mengaktifkan akunnya.
   * Pemanggil menentukan role mana yang boleh dipulihkan.
   */
  async pulihkan(tx: Tx, idUser: string, roles: readonly Role[], jenjang: Jenjang, aktifkanAkun = false): Promise<void> {
    for (const role of roles) await this.beriRole(tx, idUser, role, jenjang);
    if (aktifkanAkun) {
      await tx.$executeRaw`
        UPDATE schema_yayasan.users SET is_active = true, updated_at = now() WHERE id = ${idUser}::uuid AND deleted_at IS NULL AND NOT is_active`;
    }
    this.statusAkun?.lupakan(idUser);
  }

  private async cabutRole(tx: Tx, idUser: string, roles: Role[], jenjang: Jenjang): Promise<void> {
    await tx.$executeRaw`
      DELETE FROM schema_yayasan.user_roles ur
      USING schema_yayasan.roles r, schema_yayasan.unit_jenjang un
      WHERE ur.id_user = ${idUser}::uuid AND r.id = ur.id_role AND r.nama_role = ANY(${roles}::text[])
        AND un.id = ur.id_unit_jenjang AND un.kode_jenjang = ${jenjang}`;
  }

  private async cabutSesi(tx: Tx, idUser: string): Promise<void> {
    await tx.$executeRaw`
      UPDATE schema_yayasan.refresh_tokens SET is_revoked = true WHERE id_user = ${idUser}::uuid AND is_revoked = false`;
    this.statusAkun?.lupakan(idUser);
  }

  /** UNIQUE-nya parsial (KEP-04): dicek dengan SELECT, dan 23505 saat balapan ditangkap pemanggil lewat `bentrokUnik`. */
  private async pastikanEmailBebas(tx: Tx, email: string, kecuali: string | null): Promise<void> {
    const ada = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM schema_yayasan.users
      WHERE email = ${email} AND deleted_at IS NULL AND (${kecuali}::uuid IS NULL OR id <> ${kecuali}::uuid) LIMIT 1`;
    if (ada.length) throw new ConflictException('Email sudah dipakai');
  }

  private async tentukanUsername(tx: Tx, diminta: string | undefined, email: string | null): Promise<string> {
    if (diminta) {
      if (!POLA_USERNAME.test(diminta)) {
        throw new BadRequestException('username 3-50 karakter: huruf kecil, angka, titik, garis bawah, atau strip');
      }
      const ada = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM schema_yayasan.users WHERE username = ${diminta} AND deleted_at IS NULL LIMIT 1`;
      if (ada.length) throw new ConflictException('Username sudah dipakai');
      return diminta;
    }
    if (!email) throw new BadRequestException('Isi username atau email');
    const dasar = usernameDariEmail(email);
    const terpakai = await tx.$queryRaw<{ username: string }[]>`
      SELECT username FROM schema_yayasan.users WHERE starts_with(username, ${dasar}) AND deleted_at IS NULL`;
    try {
      return pilihUsername(dasar, new Set(terpakai.map((r) => r.username)));
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
  }
}
