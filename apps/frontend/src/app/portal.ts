import type { AuthMe, Jenjang } from '@siakad/shared-types';
import { bolehBuka } from '../lib/access';
import { HALAMAN } from './halaman';
import { host } from './host';
import { nextCocokRoute, ROUTES, type Portal, type RouteDef } from './routes.config';

const KUNCI_PORTAL = 'portal.terakhir';

/** SUPER_ADMIN global: `jenjang` role bernilai null (PLAN §4.4). */
const superAdminGlobal = (me: AuthMe) => me.roles.some((r) => r.role === 'SUPER_ADMIN' && r.jenjang === null);

/** Pemeriksaan setelah login (PLAN §4.4). Header X-Jenjang bukan bukti akses: ini hanya untuk tampilan, backend tetap memeriksa. */
export function bolehMasukHost(me: AuthMe): boolean {
  if (host.mode === 'yayasan') return superAdminGlobal(me);
  if (host.mode === 'jenjang') return superAdminGlobal(me) || (host.jenjang !== null && me.jenjang.includes(host.jenjang));
  return false;
}

/** Portal mana yang dilayani host ini: yayasan di admin.<domain>, sisanya di subdomain jenjang. */
const portalCocokHost = (p: Portal) => (host.mode === 'yayasan' ? p === 'yayasan' : p !== 'yayasan');

export function routeBoleh(me: AuthMe, r: RouteDef): boolean {
  if (r.portal === 'publik') return true;
  if (!portalCocokHost(r.portal)) return false;
  if (r.hanyaJenjang && !(host.jenjang && r.hanyaJenjang.includes(host.jenjang))) return false;
  return bolehBuka(me, r.roles, host.jenjang);
}

/** Route yang boleh dibuka user dan sudah punya halaman. */
export function routeTerbuka(me: AuthMe): RouteDef[] {
  return ROUTES.filter((r) => r.portal !== 'publik' && HALAMAN[r.kode] && routeBoleh(me, r));
}

export function portalTersedia(me: AuthMe): Portal[] {
  return [...new Set(routeTerbuka(me).map((r) => r.portal))];
}

export const NAMA_PORTAL: Record<Portal, string> = {
  publik: 'Publik',
  'siswa-ortu': 'Portal Siswa/Ortu',
  admin: 'Portal Admin/Guru',
  kasir: 'Portal Kasir',
  yayasan: 'Portal Yayasan',
};

export function halamanAwalPortal(me: AuthMe, portal: Portal): string | null {
  return routeTerbuka(me).find((r) => r.portal === portal)?.path ?? null;
}

export function ingatPortal(portal: Portal) {
  try {
    localStorage.setItem(KUNCI_PORTAL, portal);
  } catch {
    // diabaikan
  }
}

function portalTerakhir(): Portal | null {
  try {
    return (localStorage.getItem(KUNCI_PORTAL) as Portal | null) ?? null;
  } catch {
    return null;
  }
}

/**
 * Tujuan setelah login (PLAN §4.4): `next` bila boleh dibuka, satu portal langsung dibuka, beberapa portal memakai portal
 * terakhir atau pemilih portal. Null = belum ada halaman yang bisa dibuka role ini.
 */
export function tujuanSetelahLogin(me: AuthMe, next: string | null): string | null {
  const terbuka = routeTerbuka(me);
  if (next && nextCocokRoute(next, terbuka)) return next;
  const portal = portalTersedia(me);
  if (portal.length === 0) return null;
  if (portal.length === 1) return halamanAwalPortal(me, portal[0]);
  const terakhir = portalTerakhir();
  if (terakhir && portal.includes(terakhir)) return halamanAwalPortal(me, terakhir);
  return '/pilih-portal';
}

/** Alamat subdomain jenjang lain dengan protokol dan port yang sama (PUB-06 "salah jenjang"). */
export function urlJenjang(jenjang: Jenjang | 'admin'): string {
  const bagian = location.hostname.split('.');
  bagian[0] = jenjang.toLowerCase();
  return `${location.protocol}//${bagian.join('.')}${location.port ? `:${location.port}` : ''}/login`;
}
