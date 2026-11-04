import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC, type AuthUser } from '../../common/guards/access';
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
    const user: AuthUser = { sub: p.sub, jenjang: p.jenjang, roles: p.roles };
    req.user = user;
    return true;
  }
}
