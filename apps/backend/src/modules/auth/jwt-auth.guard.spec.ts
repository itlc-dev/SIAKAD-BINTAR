import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BOLEH_SANDI_BELUM_DIGANTI, IS_PUBLIC } from '../../common/guards/access';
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
const reflector = (publik: boolean | undefined, bolehSandiLama?: boolean) => ({
  getAllAndOverride: (kunci: string) => (kunci === IS_PUBLIC ? publik : kunci === BOLEH_SANDI_BELUM_DIGANTI ? bolehSandiLama : undefined),
}) as unknown as Reflector;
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
    expect(req.user).toEqual({ ...payload, must_change_password: false });
  });

  it('T2-04: token terbatas ditolak 403 SANDI_HARUS_DIGANTI di route biasa, lolos di route @BolehSandiBelumDiganti()', () => {
    const token = tokens.signAccess({ ...payload, must_change_password: true }).token;
    const e = (() => { try { new JwtAuthGuard(reflector(undefined), tokens).canActivate(buatCtx(`Bearer ${token}`).ctx); } catch (x) { return x; } })();
    expect(e).toBeInstanceOf(ForbiddenException);
    expect((e as ForbiddenException).getResponse()).toMatchObject({ kode: 'SANDI_HARUS_DIGANTI' });
    expect(new JwtAuthGuard(reflector(undefined, true), tokens).canActivate(buatCtx(`Bearer ${token}`).ctx)).toBe(true);
  });
});
