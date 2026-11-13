import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BOLEH_SANDI_BELUM_DIGANTI, IS_PUBLIC, type AuthUser } from '../../common/guards/access';
import { TokenService } from './token.service';

/**
 * Memverifikasi `Authorization: Bearer <access token>` dan mengisi `request.user` (AuthUser).
 * Route @Public() lolos tanpa token (/health, /auth/login, /auth/refresh, /verifikasi/:token bergantung padanya).
 * Role di token berlaku sampai token kedaluwarsa (15 menit); refresh membaca ulang role dari database.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly tokens: TokenService) {}

  canActivate(ctx: ExecutionContext): boolean {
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
    return true;
  }
}
