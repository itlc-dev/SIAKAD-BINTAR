import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { tenantStorage } from '../../prisma/tenant.context';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import type { AuthUser } from '../guards/access';

/** Aktor job dan trigger tanpa user login. Baris `users` dibuat 10_referensi_dasar.sql (tidak bisa login). */
export const SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000001';

/**
 * Menyusun Aktor untuk `TenantPrisma.transaksi(aktor, ...)` dari AuthUser + req.ip (CLAUDE.md §2.3).
 * Role difilter ke jenjang aktif: role global (jenjang null) + role jenjang ini. Di route yayasan (tanpa X-Jenjang)
 * hanya role global yang ikut.
 */
export function bangunAktor(user: AuthUser, jenjang: string | undefined, ip?: string): AktorDb {
  const roles = user.roles.filter((r) => r.jenjang === null || r.jenjang === jenjang).map((r) => r.role);
  return { id: user.sub, roles, ip };
}

export const Aktor = createParamDecorator((_: unknown, ctx: ExecutionContext): AktorDb => {
  const req = ctx.switchToHttp().getRequest();
  return bangunAktor(req.user as AuthUser, tenantStorage.getStore()?.jenjang, req.ip);
});
