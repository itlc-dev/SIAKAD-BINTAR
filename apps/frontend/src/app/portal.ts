import { JENJANG_LIST, type AuthMe, type Jenjang } from '@siakad/shared-types';
import { bolehBuka, bolehBukaLintasJenjang } from '../lib/access';
import { HALAMAN } from './halaman';
import { host, hostLokal, LABEL_PERPUSTAKAAN, LABEL_SIAKAD, LABEL_SSO, resolveHost } from './host';
import { nextCocokRoute, ROUTES, type Portal, type RouteDef } from './routes.config';

const KUNCI_PORTAL = 'portal.terakhir';

export type TargetUnit = Jenjang | 'admin';

/** Boleh mengakses Portal Yayasan (`admin.<domain>`): SUPER_ADMIN, YAYASAN, atau DEVELOPER global. */
export const bolehPortalYayasan = (me: AuthMe) =>
  me.roles.some((r) => (r.role === 'SUPER_ADMIN' || r.role === 'YAYASAN' || r.role === 'DEVELOPER') && r.jenjang === null);

/** Akses sistem lintas seluruh jenjang (subdomain unit mana pun): SUPER_ADMIN atau DEVELOPER global (bukan YAYASAN). */
export const aksesSemuaJenjang = (me: AuthMe) =>
  me.roles.some((r) => (r.role === 'SUPER_ADMIN' || r.role === 'DEVELOPER') && r.jenjang === null);

/** Alias kompatibilitas untuk akses lintas semua jenjang (`SUPER_ADMIN` / `DEVELOPER`). */
export const aksesGlobal = aksesSemuaJenjang;

/** Pemeriksaan setelah login (PLAN §4.4). Header X-Jenjang bukan bukti akses: ini hanya untuk tampilan, backend tetap memeriksa. */
export function bolehMasukHost(me: AuthMe): boolean {
  // Perpustakaan Yayasan melayani semua peran (katalog dan pinjaman saya); menu per peran disaring routeBoleh.
  if (host.mode === 'sso' || host.mode === 'siakad' || host.mode === 'perpustakaan') return true;
  if (host.mode === 'yayasan') return bolehPortalYayasan(me);
  if (host.mode === 'jenjang') return aksesSemuaJenjang(me) || (host.jenjang !== null && me.jenjang.includes(host.jenjang));
  return false;
}

/** Daftar unit (Portal Yayasan + jenjang) yang boleh dibuka user untuk auto-redirect atau pemilih unit SSO. */
export function tujuanUnitTersedia(me: AuthMe): TargetUnit[] {
  const daftar: TargetUnit[] = [];
  if (bolehPortalYayasan(me)) daftar.push('admin');
  for (const j of JENJANG_LIST) {
    if (me.jenjang.includes(j)) daftar.push(j);
  }
  return daftar;
}

/** Portal mana yang dilayani host ini: yayasan di admin.<domain>, sisanya di subdomain jenjang. */
const portalCocokHost = (p: Portal) => {
  if (host.mode === 'yayasan') return p === 'yayasan';
  if (host.mode === 'perpustakaan') return p === 'perpustakaan';
  return p !== 'yayasan' && p !== 'perpustakaan';
};

export function routeBoleh(me: AuthMe, r: RouteDef): boolean {
  if (r.portal === 'publik') return true;
  if (!portalCocokHost(r.portal)) return false;
  if (r.hanyaJenjang && !(host.jenjang && r.hanyaJenjang.includes(host.jenjang))) return false;
  // Host perpustakaan lintas jenjang (host.jenjang null): peran di unit mana pun cukup, bukan hanya peran global.
  if (r.portal === 'perpustakaan') return bolehBukaLintasJenjang(me, r.roles);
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
  perpustakaan: 'Perpustakaan Yayasan',
};

export function halamanAwalPortal(me: AuthMe, portal: Portal): string | null {
  const daftar = routeTerbuka(me).filter((r) => r.portal === portal);
  if (daftar.length === 0) return null;
  if (portal === 'admin') {
    const cari = (path: string) => daftar.find((r) => r.path === path)?.path;
    // UX-WF-A2: smart landing per role agar Guru/WKS/BK/Sekretaris tidak mendarat di daftar 600 siswa.
    const punya = (role: string) => me.roles.some((r) => r.role === role && (r.jenjang === null || r.jenjang === host.jenjang));
    if (punya('SUPER_ADMIN') || punya('ADMIN_JENJANG') || punya('KEPALA_SEKOLAH')) {
      return cari('/admin') ?? daftar[0]!.path;
    }
    if (punya('WAKIL_KEPALA_SEKOLAH')) return cari('/admin/jadwal') ?? daftar[0]!.path;
    if (punya('GURU') || punya('WALI_KELAS')) return cari('/admin/jadwal/saya') ?? daftar[0]!.path;
    if (punya('GURU_BK')) return cari('/admin/pengaduan') ?? daftar[0]!.path;
    if (punya('SEKRETARIS_KELAS')) return cari('/admin/absensi') ?? daftar[0]!.path;
    if (punya('BENDAHARA')) return cari('/admin/keuangan/tagihan') ?? daftar[0]!.path;
  }
  return daftar[0]!.path;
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

type LokasiRingkas = Pick<Location, 'hostname' | 'host' | 'protocol' | 'port'>;

function gantiSubdomain(labelBaru: string, path: string, lokasi: LokasiRingkas): string {
  const bagian = lokasi.hostname.split('.');
  bagian[0] = labelBaru.toLowerCase();
  const pathBersih = path.startsWith('/') ? path : `/${path}`;
  return `${lokasi.protocol}//${bagian.join('.')}${lokasi.port ? `:${lokasi.port}` : ''}${pathBersih}`;
}

/**
 * Alamat halaman login jenjang lain (PUB-06 "salah jenjang"). Produksi: subdomain jenjang dengan protokol dan port yang sama
 * (`admin.domain` menjadi `smp.domain`). Lokal (`localhost`, `127.0.0.1`): hostname tidak punya subdomain, jadi jenjang dipilih
 * lewat `?jenjang=` pada alamat yang sama (`host.ts`).
 */
export function urlJenjang(jenjang: TargetUnit, lokasi: LokasiRingkas = location): string {
  if (hostLokal(lokasi.hostname)) {
    return `${lokasi.protocol}//${lokasi.host}/login?jenjang=${jenjang === 'admin' ? 'YAYASAN' : jenjang.toUpperCase()}`;
  }
  return gantiSubdomain(jenjang, '/login', lokasi);
}

/**
 * Alamat beranda (atau path tertentu) pada unit/subdomain tujuan setelah login SSO atau saat pindah unit.
 * Berbeda dari `urlJenjang` yang selalu menunjuk ke `/login`, `urlUnit` membawa user langsung ke aplikasi karena sesi SSO sudah aktif.
 */
export function urlUnit(target: TargetUnit, path = '/', lokasi: LokasiRingkas = location): string {
  const pathBersih = path.startsWith('/') ? path : `/${path}`;
  if (hostLokal(lokasi.hostname)) {
    const u = new URL(`${lokasi.protocol}//${lokasi.host}${pathBersih}`);
    u.searchParams.set('jenjang', target === 'admin' ? 'YAYASAN' : target.toUpperCase());
    return u.toString();
  }
  return gantiSubdomain(target, pathBersih, lokasi);
}

/** Alamat pintu masuk SSO terpusat (`sso.<domain>/login`), opsional membawa `return_to` setelah login berhasil. */
export function urlSso(returnTo?: string, lokasi: LokasiRingkas = location): string {
  if (hostLokal(lokasi.hostname)) {
    const u = new URL(`${lokasi.protocol}//${lokasi.host}/login`);
    u.searchParams.set('jenjang', 'SSO');
    if (returnTo) u.searchParams.set('return_to', returnTo);
    return u.toString();
  }
  const u = new URL(gantiSubdomain(LABEL_SSO, '/login', lokasi));
  if (returnTo) u.searchParams.set('return_to', returnTo);
  return u.toString();
}

/** Alamat launcher aplikasi SSO (`sso.<domain>/aplikasi`). */
export function urlSsoBeranda(path = '/aplikasi', lokasi: LokasiRingkas = location): string {
  const pathBersih = path.startsWith('/') ? path : `/${path}`;
  if (hostLokal(lokasi.hostname)) {
    const u = new URL(`${lokasi.protocol}//${lokasi.host}${pathBersih}`);
    u.searchParams.set('jenjang', 'SSO');
    return u.toString();
  }
  return gantiSubdomain(LABEL_SSO, pathBersih, lokasi);
}

/** Alamat portal Perpustakaan Yayasan (`perpustakaan.<domain>/`). */
export function urlPerpustakaan(path = '/', lokasi: LokasiRingkas = location): string {
  const pathBersih = path.startsWith('/') ? path : `/${path}`;
  if (hostLokal(lokasi.hostname)) {
    const u = new URL(`${lokasi.protocol}//${lokasi.host}${pathBersih}`);
    u.searchParams.set('jenjang', 'PERPUSTAKAAN');
    return u.toString();
  }
  return gantiSubdomain(LABEL_PERPUSTAKAAN, pathBersih, lokasi);
}

/** Alamat hub SIAKAD (`siakad.<domain>/` atau `/pilih-unit`). */
export function urlSiakad(path = '/', lokasi: LokasiRingkas = location): string {
  const pathBersih = path.startsWith('/') ? path : `/${path}`;
  if (hostLokal(lokasi.hostname)) {
    const u = new URL(`${lokasi.protocol}//${lokasi.host}${pathBersih}`);
    u.searchParams.set('jenjang', 'SIAKAD');
    return u.toString();
  }
  return gantiSubdomain(LABEL_SIAKAD, pathBersih, lokasi);
}

/**
 * Validasi `return_to` agar aman dari open redirect dan redirect loop:
 * - Protokol dan domain induk (atau origin lokal) harus sama persis.
 * - Host tujuan harus salah satu subdomain resmi (`siakad.`, `admin.`, atau jenjang `sd.`–`smkbm.`), bukan `sso.` atau domain luar.
 * - User yang sedang login benar-benar memiliki akses ke unit tujuan tersebut.
 */
export function returnToSah(
  returnTo: string | null | undefined,
  me: AuthMe,
  lokasi: LokasiRingkas = location,
  izinkanSiakad = true,
): string | null {
  if (!returnTo?.trim()) return null;
  let u: URL;
  try {
    u = new URL(returnTo);
  } catch {
    return null;
  }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.protocol !== lokasi.protocol) return null;
  if (u.port !== lokasi.port) return null;

  if (hostLokal(lokasi.hostname)) {
    if (u.hostname !== lokasi.hostname) return null;
    const pilihan = u.searchParams.get('jenjang')?.toUpperCase() ?? null;
    const info = resolveHost(u.hostname, true, pilihan);
    if (info.mode === 'siakad') return izinkanSiakad ? u.toString() : null;
    if (info.mode === 'perpustakaan') return u.toString();
    if (info.mode === 'yayasan') return bolehPortalYayasan(me) ? u.toString() : null;
    if (info.mode === 'jenjang' && info.jenjang) {
      return aksesSemuaJenjang(me) || me.jenjang.includes(info.jenjang) ? u.toString() : null;
    }
    return null;
  }

  const domainInduk = (h: string) => h.toLowerCase().split('.').slice(1).join('.');
  const indukAsal = domainInduk(lokasi.hostname);
  if (!indukAsal || domainInduk(u.hostname) !== indukAsal) return null;

  const info = resolveHost(u.hostname, false, null);
  if (info.mode === 'siakad') return izinkanSiakad ? u.toString() : null;
  if (info.mode === 'perpustakaan') return u.toString();
  if (info.mode === 'yayasan') return bolehPortalYayasan(me) ? u.toString() : null;
  if (info.mode === 'jenjang' && info.jenjang) {
    return aksesSemuaJenjang(me) || me.jenjang.includes(info.jenjang) ? u.toString() : null;
  }
  return null;
}
