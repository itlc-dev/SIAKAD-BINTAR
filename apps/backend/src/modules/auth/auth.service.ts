import { Injectable, UnauthorizedException, HttpException, HttpStatus } from '@nestjs/common';
import { JENJANG_LIST, type AuthMe, type Jenjang, type LoginResponse, type RoleAssignment, type Role, type TokenPair } from '@siakad/shared-types';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { LoginRateLimiter } from './login-rate-limiter';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

const GAGAL_LOGIN = 'Username atau kata sandi salah';

/** Profil + role + jenjang untuk satu user aktif. Dipakai login, refresh, dan GET /auth/me. */
export function susunProfil(u: {
  id: string; username: string; nama_lengkap: string; email: string | null; avatar_url: string | null;
  user_roles: { role: { nama_role: string }; unit_jenjang: { kode_jenjang: string; is_active: boolean } | null }[];
  user_jenjang_access: { unit_jenjang: { kode_jenjang: string; is_active: boolean } }[];
}): AuthMe {
  const roles: RoleAssignment[] = u.user_roles
    .filter((r) => r.unit_jenjang === null || r.unit_jenjang.is_active)
    .map((r) => ({ role: r.role.nama_role as Role, jenjang: (r.unit_jenjang?.kode_jenjang ?? null) as Jenjang | null }));
  const semuaJenjang = roles.some((r) => r.role === 'SUPER_ADMIN' && r.jenjang === null);
  const jenjang = semuaJenjang
    ? [...JENJANG_LIST]
    : JENJANG_LIST.filter((j) =>
        u.user_jenjang_access.some((a) => a.unit_jenjang.is_active && a.unit_jenjang.kode_jenjang === j)
        || roles.some((r) => r.jenjang === j));
  // SEMENTARA (T2-04): kolom `users.activated_at` baru ada setelah T2-02, jadi semua akun dianggap aktif sampai T2-04.
  return { id: u.id, username: u.username, nama_lengkap: u.nama_lengkap, email: u.email, avatar_url: u.avatar_url, roles, jenjang, must_change_password: false };
}

const INCLUDE_PROFIL = {
  user_roles: { include: { role: true, unit_jenjang: true } },
  user_jenjang_access: { include: { unit_jenjang: true } },
} as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly password: PasswordService,
    private readonly tokens: TokenService,
    private readonly limiter: LoginRateLimiter,
  ) {}

  async login(username: string, password: string, ip: string | undefined, device: string | undefined): Promise<LoginResponse> {
    const uname = username.trim().toLowerCase();
    if (!this.limiter.izinkan(`${ip ?? '-'}|${uname}`)) {
      throw new HttpException('Terlalu banyak percobaan login. Coba lagi satu menit lagi', HttpStatus.TOO_MANY_REQUESTS);
    }
    const db = this.tenant.yayasan;
    const user = await db.user.findFirst({ where: { username: uname, deleted_at: null }, include: INCLUDE_PROFIL });
    const cocok = user?.password_hash && user.is_active
      ? await this.password.verify(password, user.password_hash)
      : await this.password.tolakDenganWaktuSama(password);
    if (!user || !cocok) throw new UnauthorizedException(GAGAL_LOGIN);
    await db.user.update({ where: { id: user.id }, data: { last_login_at: new Date() } });
    const profil = susunProfil(user);
    return { ...(await this.terbitkan(profil, device)), user: profil };
  }

  /**
   * Rotasi: token lama dicabut, token baru terbit. Token yang sudah dicabut dipakai lagi = kemungkinan dicuri, jadi
   * SEMUA sesi user itu dicabut. `updateMany` dengan syarat is_revoked=false membuat dua refresh bersamaan tidak
   * sama-sama lolos (hanya satu yang mengubah 1 baris).
   */
  async refresh(refreshToken: string, device: string | undefined): Promise<TokenPair> {
    const db = this.tenant.yayasan;
    const hash = this.tokens.hashRefresh(refreshToken);
    const row = await db.refreshToken.findUnique({ where: { token_hash: hash } });
    if (!row) throw new UnauthorizedException('Refresh token tidak valid');
    if (row.is_revoked) {
      await db.refreshToken.updateMany({ where: { id_user: row.id_user, is_revoked: false }, data: { is_revoked: true } });
      throw new UnauthorizedException('Refresh token sudah dipakai. Silakan login ulang');
    }
    if (row.expires_at.getTime() <= Date.now()) throw new UnauthorizedException('Refresh token kedaluwarsa');
    const dicabut = await db.refreshToken.updateMany({ where: { id: row.id, is_revoked: false }, data: { is_revoked: true } });
    if (dicabut.count !== 1) throw new UnauthorizedException('Refresh token sudah dipakai. Silakan login ulang');
    const user = await db.user.findFirst({ where: { id: row.id_user, deleted_at: null, is_active: true }, include: INCLUDE_PROFIL });
    if (!user) throw new UnauthorizedException('Akun tidak aktif');
    return this.terbitkan(susunProfil(user), device ?? row.device_info ?? undefined);
  }

  /** Mencabut satu refresh token milik user yang sedang login. Token milik orang lain diabaikan (tidak membocorkan keberadaannya). */
  async logout(idUser: string, refreshToken: string): Promise<void> {
    await this.tenant.yayasan.refreshToken.updateMany({
      where: { id_user: idUser, token_hash: this.tokens.hashRefresh(refreshToken), is_revoked: false },
      data: { is_revoked: true },
    });
  }

  async me(idUser: string): Promise<AuthMe> {
    const user = await this.tenant.yayasan.user.findFirst({
      where: { id: idUser, deleted_at: null, is_active: true }, include: INCLUDE_PROFIL,
    });
    if (!user) throw new UnauthorizedException('Akun tidak aktif');
    return susunProfil(user);
  }

  private async terbitkan(profil: AuthMe, device: string | undefined): Promise<TokenPair> {
    const access = this.tokens.signAccess({ sub: profil.id, jenjang: profil.jenjang, roles: profil.roles });
    const refresh = this.tokens.buatRefresh();
    await this.tenant.yayasan.refreshToken.create({
      data: { id_user: profil.id, token_hash: refresh.hash, device_info: device?.slice(0, 255) ?? null, expires_at: refresh.expires_at },
    });
    return { access_token: access.token, refresh_token: refresh.token, expires_in: access.expires_in };
  }
}
