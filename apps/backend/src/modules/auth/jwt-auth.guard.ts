import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC } from '../../common/guards/access';

/**
 * KERANGKA H1-H2 (LP-07). Belum memverifikasi JWT, sehingga FAIL-CLOSED: hanya route @Public() yang lolos.
 * AuthModule (Yosua, H3) mengisi `request.user` (AuthUser) di sini. Perilaku terhadap @Public() jangan diubah,
 * karena /health, /auth/login, dan /verifikasi/:token bergantung padanya.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    throw new UnauthorizedException('Autentikasi belum aktif (menunggu AuthModule, H3)');
  }
}
