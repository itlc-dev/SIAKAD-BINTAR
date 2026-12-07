import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BOLEH_SANDI_BELUM_DIGANTI, IS_PUBLIC, type AuthUser } from '../../common/guards/access';
import { StatusAkunService } from './status-akun.service';
import { TokenService } from './token.service';

/**
 * Memverifikasi `Authorization: Bearer <access token>` dan mengisi `request.user` (AuthUser).
 * Route @Public() lolos tanpa token (/health, /auth/login, /auth/refresh, /verifikasi/:token bergantung padanya).
 * Role di token berlaku sampai token kedaluwarsa (15 menit); refresh membaca ulang role dari database.
 * BUG-043: status akun (aktif, belum dihapus) diperiksa tiap request lewat `StatusAkunService` (cache 30 detik per proses), jadi akun
 * yang dicabut tidak bisa memakai token lamanya sampai kedaluwarsa.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    @Optional() private readonly status?: StatusAkunService,
  ) {}

  canActivate(ctx: ExecutionContext): boolean | Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;
    const [skema, token] = header?.split(' ') ?? [];
    if (skema !== 'Bearer' || !token) throw new UnauthorizedException('Token tidak ada');
    const p = this.tokens.verifyAccess(token);
    const user: AuthUser = { sub: p.sub, jenjang: p.jenjang, roles: p.roles, must_change_password: p.must_change_password === true };
    req.user = user;
    // T2-04: token terbatas akun belum aktif hanya boleh ke /auth/me, /auth/logout, /auth/ganti-sandi. Diperiksa di sini
    // (guard pertama) supaya berlaku untuk semua route, termasuk yang lupa memasang dekorator apa pun.
    if (user.must_change_password
        && !this.reflector.getAllAndOverride<boolean>(BOLEH_SANDI_BELUM_DIGANTI, [ctx.getHandler(), ctx.getClass()])) {
      throw new ForbiddenException({ message: 'Anda wajib mengganti kata sandi sebelum melanjutkan', kode: 'SANDI_HARUS_DIGANTI' });
    }
    // Saklar khusus uji e2e (token palsu tanpa database): hanya berlaku saat NODE_ENV=test.
    if (!this.status || (process.env.NODE_ENV === 'test' && process.env.STATUS_AKUN_CEK === 'off')) return true;
    const adalahOrtu = user.roles.some((r) => r.role === 'ORANG_TUA');
    const cek = adalahOrtu ? this.status.status(user.sub, undefined, true) : this.status.status(user.sub);
    return cek.then((s) => {
      if (!s.aktif) throw new UnauthorizedException('Akun tidak aktif atau sudah dihapus. Silakan hubungi admin');
      // Akun kembali belum aktif (sandi baru direset) tetapi tokennya masih token penuh: token lama sebelum reset, tolak.
      // Akun orang tua tidak memakai aktivasi (USL-012 butir 10), jadi dilewati.
      if (s.belumAktif && !user.must_change_password && !adalahOrtu) {
        throw new UnauthorizedException('Sandi akun ini baru direset. Silakan masuk lagi');
      }
      return true;
    });
  }
}
