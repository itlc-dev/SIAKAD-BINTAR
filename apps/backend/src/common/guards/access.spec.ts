import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Jenjang, Role } from '@siakad/shared-types';
import { tenantStorage } from '../../prisma/tenant.context';
import { JenjangScopeGuard, RolesGuard, type AuthUser } from './access';

const ctx = (user: AuthUser) => ({
  getHandler: () => function handler() {},
  getClass: () => class Kelas {},
  switchToHttp: () => ({ getRequest: () => ({ user }) }),
}) as unknown as ExecutionContext;

const refl = (meta: Record<string, unknown>) => ({ getAllAndOverride: (k: string) => meta[k] }) as unknown as Reflector;
const guru: AuthUser = { sub: 'u', jenjang: ['SD'], roles: [{ role: 'GURU', jenjang: 'SD' }] };
const sa: AuthUser = { sub: 'a', jenjang: ['SD', 'SMP', 'MTS', 'SMA', 'SMKTR'], roles: [{ role: 'SUPER_ADMIN', jenjang: null }] };
const dev: AuthUser = { sub: 'd', jenjang: [], roles: [{ role: 'DEVELOPER', jenjang: null }] };
const yayasan: AuthUser = { sub: 'y', jenjang: [], roles: [{ role: 'YAYASAN', jenjang: null }] };
const di = <T>(jenjang: Jenjang, fn: () => T) => tenantStorage.run({ jenjang, verified: false }, fn);

describe('JenjangScopeGuard', () => {
  it('route yayasan (tanpa @JenjangScope) lolos tanpa X-Jenjang', () => {
    expect(new JenjangScopeGuard(refl({})).canActivate(ctx(guru))).toBe(true);
  });

  it('route berjenjang tanpa header X-Jenjang = 403', () => {
    expect(() => new JenjangScopeGuard(refl({ jenjang_scope: [] })).canActivate(ctx(guru))).toThrow(ForbiddenException);
  });

  it('X-Jenjang jenjang yang tidak diakses user = 403', () => {
    expect(() => di('SMKTR', () => new JenjangScopeGuard(refl({ jenjang_scope: [] })).canActivate(ctx(guru)))).toThrow(/akses ke jenjang/);
  });

  it('jenjang yang diakses lolos dan menandai verified', () => {
    di('SD', () => {
      expect(new JenjangScopeGuard(refl({ jenjang_scope: [] })).canActivate(ctx(guru))).toBe(true);
      expect(tenantStorage.getStore()?.verified).toBe(true);
    });
  });

  it('SUPER_ADMIN lolos ke jenjang mana pun, tetapi @JenjangScope(SMKTR) tetap membatasi fitur', () => {
    expect(di('SMA', () => new JenjangScopeGuard(refl({ jenjang_scope: [] })).canActivate(ctx(sa)))).toBe(true);
    expect(() => di('SD', () => new JenjangScopeGuard(refl({ jenjang_scope: ['SMKTR'] })).canActivate(ctx(sa)))).toThrow(/tidak tersedia/);
  });
});

describe('RolesGuard (fail-closed)', () => {
  it('menolak route tanpa @Roles() dan tanpa @Public()', () => {
    expect(() => new RolesGuard(refl({})).canActivate(ctx(guru))).toThrow(/@Roles/);
  });

  it('role yang tidak terdaftar ditolak, SUPER_ADMIN selalu lolos', () => {
    const roles: Role[] = ['KASIR'];
    expect(() => new RolesGuard(refl({ roles })).canActivate(ctx(guru))).toThrow(ForbiddenException);
    expect(new RolesGuard(refl({ roles })).canActivate(ctx(sa))).toBe(true);
  });

  it('@Authenticated(): role berjenjang lolos tanpa X-Jenjang (T1: /auth/me, /auth/logout)', () => {
    const admin: AuthUser = { sub: 'a', jenjang: ['SD'], roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] };
    expect(new RolesGuard(refl({ authenticated: true })).canActivate(ctx(admin))).toBe(true);
  });

  it('@Authenticated() hanya melewati pencocokan role; route lain tetap menolak tanpa X-Jenjang', () => {
    const admin: AuthUser = { sub: 'a', jenjang: ['SD'], roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] };
    expect(() => new RolesGuard(refl({ roles: ['ADMIN_JENJANG'] })).canActivate(ctx(admin))).toThrow(ForbiddenException);
  });

  it('role jenjang hanya berlaku di jenjangnya', () => {
    const g = new RolesGuard(refl({ roles: ['GURU'] }));
    expect(di('SD', () => g.canActivate(ctx(guru)))).toBe(true);
    expect(() => di('SMKTR', () => g.canActivate(ctx(guru)))).toThrow(ForbiddenException);
  });

  it('PRM-01 / K-02 & PRM-09 / K-03: DEVELOPER terblokir dari uang/nilai; route khusus DEVELOPER menolak SUPER_ADMIN', () => {
    // DEVELOPER tidak boleh masuk endpoint kasir atau penilaian
    expect(() => new RolesGuard(refl({ roles: ['KASIR'] })).canActivate(ctx(dev))).toThrow(ForbiddenException);
    expect(() => new RolesGuard(refl({ roles: ['GURU', 'WALI_KELAS'] })).canActivate(ctx(dev))).toThrow(ForbiddenException);
    // DEVELOPER & SUPER_ADMIN boleh masuk audit log
    expect(new RolesGuard(refl({ roles: ['DEVELOPER', 'SUPER_ADMIN'] })).canActivate(ctx(dev))).toBe(true);
    expect(new RolesGuard(refl({ roles: ['DEVELOPER', 'SUPER_ADMIN'] })).canActivate(ctx(sa))).toBe(true);
    // Route khusus DEVELOPER (bulk-generate) hanya lolos DEVELOPER, menolak SUPER_ADMIN
    expect(new RolesGuard(refl({ roles: ['DEVELOPER'] })).canActivate(ctx(dev))).toBe(true);
    expect(() => new RolesGuard(refl({ roles: ['DEVELOPER'] })).canActivate(ctx(sa))).toThrow(ForbiddenException);
  });

  it('YAYASAN bersifat non-bypass: ditolak pada route unit & manajemen user, hanya lolos pada @Roles yang menyebut YAYASAN', () => {
    expect(() => di('SD', () => new JenjangScopeGuard(refl({ jenjang_scope: [] })).canActivate(ctx(yayasan)))).toThrow(ForbiddenException);
    expect(() => new RolesGuard(refl({ roles: ['ADMIN_JENJANG'] })).canActivate(ctx(yayasan))).toThrow(ForbiddenException);
    expect(() => new RolesGuard(refl({ roles: ['KASIR'] })).canActivate(ctx(yayasan))).toThrow(ForbiddenException);
    expect(() => new RolesGuard(refl({ roles: ['DEVELOPER'] })).canActivate(ctx(yayasan))).toThrow(ForbiddenException);
    expect(new RolesGuard(refl({ roles: ['YAYASAN', 'SUPER_ADMIN'] })).canActivate(ctx(yayasan))).toBe(true);
    expect(new RolesGuard(refl({ roles: ['DEVELOPER', 'SUPER_ADMIN', 'YAYASAN'] })).canActivate(ctx(yayasan))).toBe(true);
  });
});
