import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Jenjang, Role } from '@siakad/shared-types';
import { tenantStorage } from '../../prisma/tenant.context';

export interface AuthUser {
  sub: string;
  jenjang: Jenjang[];
  /** jenjang null = role berlaku global (Delta D1 di API_AND_DB_LOGIC.md). */
  roles: { role: Role; jenjang: Jenjang | null }[];
  /** Token terbatas akun belum aktif (Tahap 2, T2-04). JwtAuthGuard menolak route selain yang bertanda @BolehSandiBelumDiganti(). */
  must_change_password?: boolean;
}

export const IS_PUBLIC = 'is_public';
export const ROLES = 'roles';
export const JENJANG_SCOPE = 'jenjang_scope';
export const AUTHENTICATED = 'authenticated';
export const Public = () => SetMetadata(IS_PUBLIC, true);
/**
 * Semua user yang sudah login lolos, tanpa memeriksa role atau jenjang. Hanya untuk route milik diri sendiri di schema_yayasan
 * (`/auth/me`, `/auth/logout`). Jangan dipakai pada route yang membaca atau menulis data orang lain.
 */
export const Authenticated = () => SetMetadata(AUTHENTICATED, true);
export const BOLEH_SANDI_BELUM_DIGANTI = 'boleh_sandi_belum_diganti';
/** Route yang tetap boleh dipanggil token terbatas (T2-04): hanya `/auth/me`, `/auth/logout`, `/auth/ganti-sandi`. */
export const BolehSandiBelumDiganti = () => SetMetadata(BOLEH_SANDI_BELUM_DIGANTI, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);
/** Tanpa argumen: wajib X-Jenjang + punya akses. Dengan argumen: hanya jenjang tersebut, mis. @JenjangScope('SMKTR', 'SMKBM'). */
export const JenjangScope = (...allowed: Jenjang[]) => SetMetadata(JENJANG_SCOPE, allowed);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser =>
  ctx.switchToHttp().getRequest().user);

export function hasRole(user: AuthUser, roles: Role[], jenjang?: Jenjang): boolean {
  return user.roles.some((r) => roles.includes(r.role) && (r.jenjang === null || r.jenjang === jenjang));
}

/** Urutan global: JwtAuthGuard, JenjangScopeGuard, RolesGuard. */
@Injectable()
export class JenjangScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const allowed = this.reflector.getAllAndOverride<Jenjang[] | undefined>(JENJANG_SCOPE, [ctx.getHandler(), ctx.getClass()]);
    if (allowed === undefined) return true; // Route schema_yayasan
    const store = tenantStorage.getStore();
    if (!store) throw new ForbiddenException('Header X-Jenjang wajib dikirim');
    const { jenjang } = store;
    if (allowed.length && !allowed.includes(jenjang)) throw new ForbiddenException(`Fitur ini tidak tersedia untuk ${jenjang}`);
    const user: AuthUser = ctx.switchToHttp().getRequest().user;
    if (!hasRole(user, ['SUPER_ADMIN', 'DEVELOPER']) && !user.jenjang.includes(jenjang)) {
      throw new ForbiddenException('Anda tidak memiliki akses ke jenjang ini');
    }
    store.verified = true;
    return true;
  }
}

/**
 * Fail-closed: route tanpa @Roles() dan tanpa @Public() ditolak.
 * PRM-01 / K-02 & PRM-09 / K-03:
 * - DEVELOPER tidak otomatis melompati @Roles(...) lain (tanpa hak tulis uang dan nilai).
 * - Route khusus `@Roles('DEVELOPER')` (mis. bulk-generate, rollback) tidak boleh dilompati SUPER_ADMIN.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    // JwtAuthGuard (lebih dulu) sudah memastikan user ada; @Authenticated() hanya melewati pencocokan role.
    if (this.reflector.getAllAndOverride<boolean>(AUTHENTICATED, targets)) return true;
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, targets);
    if (!roles?.length) throw new ForbiddenException('Route belum mendeklarasikan @Roles()');
    const user: AuthUser = ctx.switchToHttp().getRequest().user;
    const khususDeveloper = roles.length === 1 && roles[0] === 'DEVELOPER';
    const diizinkan: Role[] = khususDeveloper ? [...roles] : ['SUPER_ADMIN', ...roles];
    if (!hasRole(user, diizinkan, tenantStorage.getStore()?.jenjang)) {
      throw new ForbiddenException('Role Anda tidak diizinkan');
    }
    return true;
  }
}
