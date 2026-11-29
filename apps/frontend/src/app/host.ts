import { JENJANG_LIST, type Jenjang } from '@siakad/shared-types';

/** Resolusi host (PLAN frontend §4.1 + SSO internal USL-033): label pertama hostname menentukan mode dan jenjang. */
export type HostMode = 'jenjang' | 'yayasan' | 'sso' | 'siakad' | 'ppdb' | 'perpustakaan' | 'verifikasi' | 'invalid';

/** Subdomain gerbang autentikasi SSO & launcher aplikasi lintas yayasan (`sso.<domain>`). */
export const LABEL_SSO = 'sso';

/** Subdomain hub SIAKAD (`/pilih-unit` & auto-redirect jenjang: tujuan tombol "Login SIAKAD" di landing page). */
export const LABEL_SIAKAD = 'siakad';

/** Subdomain portal pendaftar PPDB publik (tanpa login, semua jenjang): `ppdb.<domain>` (Gelombang 3 · S1). */
export const LABEL_PPDB = 'ppdb';

/** Subdomain portal Perpustakaan Yayasan (lintas jenjang, perlu login SSO): `perpustakaan.<domain>` (Gelombang 3 · S2). */
export const LABEL_PERPUSTAKAAN = 'perpustakaan';

/** Subdomain verifikasi dokumen publik (tujuan QR rapor, surat, kwitansi; tanpa login): `verifikasi.<domain>` (Gelombang 3 · S3). */
export const LABEL_VERIFIKASI = 'verifikasi';

export interface HostInfo {
  mode: HostMode;
  /** `X-Jenjang` default. Null pada mode yayasan, sso, dan invalid. */
  jenjang: Jenjang | null;
}

const KUNCI_DEV = 'dev.jenjang';
const LOKAL = ['localhost', '127.0.0.1'];

/** Host pengembangan lokal: jenjang dipilih lewat `?jenjang=` (bukan subdomain), karena hostname-nya tidak punya subdomain. */
export const hostLokal = (hostname: string): boolean => LOKAL.includes(hostname);

function daftarJenjang(nilai: string | null | undefined): Jenjang | null {
  const besar = nilai?.toUpperCase();
  return (JENJANG_LIST as readonly string[]).includes(besar ?? '') ? (besar as Jenjang) : null;
}

function bacaDev(): string | null {
  try {
    // ?jenjang=SMKTR atau ?jenjang=SSO di dev, untuk uji tema dan alur SSO.
    const dariUrl = new URLSearchParams(location.search).get('jenjang');
    if (dariUrl) localStorage.setItem(KUNCI_DEV, dariUrl.toUpperCase());
    return localStorage.getItem(KUNCI_DEV);
  } catch {
    return null; // localStorage dinonaktifkan: pakai VITE_DEV_JENJANG
  }
}

/** Fungsi murni agar bisa diuji: `dev` hanya true pada `import.meta.env.DEV`. */
export function resolveHost(hostname: string, dev: boolean, devJenjang: string | null): HostInfo {
  if (LOKAL.includes(hostname)) {
    if (!dev) return { mode: 'invalid', jenjang: null };
    const pilihan = (devJenjang ?? '').toUpperCase();
    if (pilihan === 'YAYASAN') return { mode: 'yayasan', jenjang: null };
    if (pilihan === 'SSO') return { mode: 'sso', jenjang: null };
    if (pilihan === 'SIAKAD') return { mode: 'siakad', jenjang: null };
    if (pilihan === 'PPDB') return { mode: 'ppdb', jenjang: null };
    if (pilihan === 'PERPUSTAKAAN') return { mode: 'perpustakaan', jenjang: null };
    if (pilihan === 'VERIFIKASI') return { mode: 'verifikasi', jenjang: null };
    const jenjang = daftarJenjang(pilihan);
    return jenjang ? { mode: 'jenjang', jenjang } : { mode: 'invalid', jenjang: null };
  }
  const label = hostname.split('.')[0]?.toLowerCase();
  if (label === 'admin') return { mode: 'yayasan', jenjang: null };
  if (label === LABEL_SSO) return { mode: 'sso', jenjang: null };
  if (label === LABEL_SIAKAD) return { mode: 'siakad', jenjang: null };
  if (label === LABEL_PPDB) return { mode: 'ppdb', jenjang: null };
  if (label === LABEL_PERPUSTAKAAN) return { mode: 'perpustakaan', jenjang: null };
  if (label === LABEL_VERIFIKASI) return { mode: 'verifikasi', jenjang: null };
  const jenjang = daftarJenjang(label);
  return jenjang ? { mode: 'jenjang', jenjang } : { mode: 'invalid', jenjang: null };
}

export const host: HostInfo = resolveHost(
  location.hostname,
  import.meta.env.DEV,
  import.meta.env.DEV ? (bacaDev() ?? import.meta.env.VITE_DEV_JENJANG ?? null) : null,
);

/** Pasang `data-jenjang` di <html> saat boot (PLAN §4.5). Yayasan memakai nilai YAYASAN. */
export function pasangTema() {
  document.documentElement.setAttribute('data-jenjang', host.jenjang ?? 'YAYASAN');
}
