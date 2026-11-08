import type { AuthMe, Jenjang, Role } from '@siakad/shared-types';

/** Sama dengan `hasRole` di backend (`common/guards/access.ts`). `jenjang: null` pada role berarti berlaku global. */
export function hasRole(me: Pick<AuthMe, 'roles'>, roles: Role[], jenjang: Jenjang | null): boolean {
  return me.roles.some((r) => roles.includes(r.role) && (r.jenjang === null || r.jenjang === jenjang));
}

/** Sama dengan RolesGuard: SUPER_ADMIN selalu lolos, route tanpa roles ditolak (fail-closed). */
export function bolehBuka(me: Pick<AuthMe, 'roles'>, roles: Role[] | undefined, jenjang: Jenjang | null): boolean {
  if (!roles?.length) return false;
  return hasRole(me, ['SUPER_ADMIN', ...roles], jenjang);
}
