import type { AuthMe, Jenjang, Role } from '@siakad/shared-types';

/** Sama dengan `hasRole` di backend (`common/guards/access.ts`). `jenjang: null` pada role berarti berlaku global. */
export function hasRole(me: Pick<AuthMe, 'roles'>, roles: Role[], jenjang: Jenjang | null): boolean {
  return me.roles.some((r) => roles.includes(r.role) && (r.jenjang === null || r.jenjang === jenjang));
}

/**
 * Untuk host lintas jenjang non-yayasan (Perpustakaan Yayasan): cukup memegang salah satu peran di unit mana pun. Tetap hanya
 * penyaring tampilan; backend memeriksa peran yang sebenarnya.
 */
export function bolehBukaLintasJenjang(me: Pick<AuthMe, 'roles'>, roles: Role[] | undefined): boolean {
  if (!roles?.length) return false;
  return me.roles.some((r) => r.role === 'SUPER_ADMIN' || roles.includes(r.role));
}

/** Role yang berlaku di jenjang `jenjang` (role global `jenjang: null` ikut). Dipakai untuk label peran di menu profil. */
export function roleDiJenjang<R extends { jenjang: Jenjang | null }>(roles: R[], jenjang: Jenjang | null): R[] {
  return roles.filter((r) => r.jenjang === null || r.jenjang === jenjang);
}

/**
 * Sama dengan RolesGuard (PRM-01 / K-02, PRM-09 / K-03):
 * - Route tanpa roles ditolak (fail-closed).
 * - DEVELOPER tidak otomatis lolos ke route lain (tanpa hak tulis uang/nilai).
 * - Route khusus `['DEVELOPER']` tidak dilompati SUPER_ADMIN.
 */
export function bolehBuka(me: Pick<AuthMe, 'roles'>, roles: Role[] | undefined, jenjang: Jenjang | null): boolean {
  if (!roles?.length) return false;
  const khususDeveloper = roles.length === 1 && roles[0] === 'DEVELOPER';
  return hasRole(me, khususDeveloper ? [...roles] : ['SUPER_ADMIN', ...roles], jenjang);
}
