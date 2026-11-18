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

describe('JwtAuthGuard: status akun (BUG-043)', () => {
  const rahasia = process.env.JWT_ACCESS_SECRET;
  const buat = async (s: { aktif: boolean; belumAktif: boolean }, klaim: { must_change_password?: boolean; roles?: { role: string; jenjang: string | null }[] } = {}) => {
    const { TokenService } = await import('./token.service');
    const tokens = new TokenService();
    const { token } = tokens.signAccess({ sub: 'u-1', jenjang: ['SMP'], roles: (klaim.roles ?? [{ role: 'GURU', jenjang: 'SMP' }]) as never, must_change_password: klaim.must_change_password });
    const req: Record<string, unknown> = { headers: { authorization: `Bearer ${token}` } };
    const ctx = { getHandler: () => null, getClass: () => null, switchToHttp: () => ({ getRequest: () => req }) } as never;
    const reflector = { getAllAndOverride: (k: string) => (k === 'boleh_sandi_belum_diganti' ? true : undefined) } as never;
    const status = { status: async () => s } as never;
    return new JwtAuthGuard(reflector, tokens, status).canActivate(ctx);
  };
  const saklar = process.env.STATUS_AKUN_CEK;
  beforeAll(() => { process.env.JWT_ACCESS_SECRET ??= 'rahasia-uji-akses-0123456789'; process.env.STATUS_AKUN_CEK = 'on'; });
  afterAll(() => {
    if (rahasia === undefined) delete process.env.JWT_ACCESS_SECRET;
    if (saklar === undefined) delete process.env.STATUS_AKUN_CEK; else process.env.STATUS_AKUN_CEK = saklar;
  });

  it('akun aktif: lolos', async () => {
    await expect(buat({ aktif: true, belumAktif: false })).resolves.toBe(true);
  });
  it('akun dinonaktifkan atau dihapus: token lama ditolak 401', async () => {
    await expect(buat({ aktif: false, belumAktif: false })).rejects.toThrow(/tidak aktif/);
  });
  it('sandi baru direset (belum aktif) dengan token penuh lama: 401; token terbatas sesudah login ulang: lolos', async () => {
    await expect(buat({ aktif: true, belumAktif: true })).rejects.toThrow(/baru direset/);
    await expect(buat({ aktif: true, belumAktif: true }, { must_change_password: true })).resolves.toBe(true);
  });
  it('akun orang tua tidak memakai aktivasi: tidak ditolak', async () => {
    await expect(buat({ aktif: true, belumAktif: true }, { roles: [{ role: 'ORANG_TUA', jenjang: 'SMP' }] })).resolves.toBe(true);
  });
});
