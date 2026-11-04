import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard';
import { TokenService } from './token.service';

const buatCtx = (authorization?: string) => {
  const req: Record<string, unknown> = { headers: authorization ? { authorization } : {} };
  const ctx = {
    getHandler: () => function handler() {},
    getClass: () => class Kelas {},
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { ctx, req };
};
const reflector = (publik: boolean | undefined) => ({ getAllAndOverride: () => publik }) as unknown as Reflector;
const payload = { sub: 'u-1', jenjang: ['SD' as const], roles: [{ role: 'GURU' as const, jenjang: 'SD' as const }] };

describe('JwtAuthGuard', () => {
  const tokens = new TokenService();

  it('meloloskan route @Public() tanpa token', () => {
    expect(new JwtAuthGuard(reflector(true), tokens).canActivate(buatCtx().ctx)).toBe(true);
  });

  it('menolak route lain tanpa header Authorization', () => {
    expect(() => new JwtAuthGuard(reflector(undefined), tokens).canActivate(buatCtx().ctx)).toThrow(UnauthorizedException);
  });

  it('menolak skema selain Bearer dan token sampah', () => {
    const g = new JwtAuthGuard(reflector(undefined), tokens);
    expect(() => g.canActivate(buatCtx('Basic abc').ctx)).toThrow(UnauthorizedException);
    expect(() => g.canActivate(buatCtx('Bearer sampah').ctx)).toThrow(UnauthorizedException);
  });

  it('mengisi request.user dari access token yang sah', () => {
    const { ctx, req } = buatCtx(`Bearer ${tokens.signAccess(payload).token}`);
    expect(new JwtAuthGuard(reflector(undefined), tokens).canActivate(ctx)).toBe(true);
    expect(req.user).toEqual(payload);
  });
});
