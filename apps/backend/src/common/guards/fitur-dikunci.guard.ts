import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export const FITUR_DIKUNCI = 'fitur_dikunci';
export const PESAN_FITUR_DIKUNCI = 'Fitur ini sedang dalam pengembangan';

/**
 * F3-14 (SCOPE.md §3): route fitur yang dikunci ditolak 503 `FITUR_DALAM_PENGEMBANGAN`, dengan pesan yang sama dengan UI.
 * Kode modulnya dibiarkan (tidak dihapus) supaya bisa dibuka lagi dengan mencabut dekorator ini, setelah keputusan Yosua.
 */
export const FiturDikunci = () => SetMetadata(FITUR_DIKUNCI, true);

/** Guard global PERTAMA (sebelum JwtAuthGuard), supaya route @Public() milik fitur terkunci (mis. PPDB) ikut tertolak. */
@Injectable()
export class FiturDikunciGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(FITUR_DIKUNCI, [ctx.getHandler(), ctx.getClass()])) {
      throw new HttpException({ message: PESAN_FITUR_DIKUNCI, kode: 'FITUR_DALAM_PENGEMBANGAN' }, HttpStatus.SERVICE_UNAVAILABLE);
    }
    return true;
  }
}
