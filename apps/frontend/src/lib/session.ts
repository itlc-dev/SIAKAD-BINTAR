import type { ApiResponse, TokenPair } from '@siakad/shared-types';
import axios, { type AxiosError } from 'axios';

/**
 * Sesi SSO lintas subdomain (PLAN frontend §6.2-§6.3 + SSO internal).
 * - Access token hanya di memori.
 * - Refresh token dikelola oleh backend melalui HttpOnly cookie `siakad_rt` (Domain=.ypbinatarunajaya.sch.id di produksi),
 *   tidak lagi disimpan di `localStorage` sehingga aman dari XSS dan otomatis terbagi ke seluruh subdomain.
 * - `navigator.locks` menjaga satu rotasi pada subdomain yang sama; bila tab di subdomain berbeda merotasi bersamaan
 *   (`TOKEN_SEDANG_DIROTASI`), klien mengulang 1x singkat memakai cookie baru dari browser.
 */
const KUNCI_RT_LAMA = 'siakad.rt';
const KUNCI_LOGOUT = 'siakad.logout_at';
const TUNDA_ULANG_ROTASI_MS = 150;

let accessToken: string | null = null;
let sedangRefresh: Promise<boolean> | null = null;
let saatBerakhir: (() => void) | null = null;

function hapusRtLama() {
  try {
    localStorage.removeItem(KUNCI_RT_LAMA);
  } catch {
    // localStorage nonaktif
  }
}

function siarkanLogout() {
  try {
    localStorage.setItem(KUNCI_LOGOUT, String(Date.now()));
  } catch {
    // localStorage nonaktif
  }
}

// Instans polos tanpa interceptor agar refresh tidak memicu refresh lagi. `withCredentials` mengirim cookie HttpOnly `siakad_rt`.
const polos = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL, withCredentials: true });

async function panggilRefresh(): Promise<TokenPair | null> {
  const res = await polos.post<ApiResponse<TokenPair>>('/auth/refresh', {});
  return res.data.data ?? null;
}

async function refreshSekali(): Promise<boolean> {
  for (let percobaan = 0; percobaan < 2; percobaan++) {
    try {
      const pasangan = await panggilRefresh();
      if (!pasangan) return false;
      session.simpan(pasangan);
      return true;
    } catch (err) {
      const kode = (err as AxiosError<ApiResponse<null>>)?.response?.data?.kode;
      if (percobaan === 0 && kode === 'TOKEN_SEDANG_DIROTASI') {
        await new Promise((r) => setTimeout(r, TUNDA_ULANG_ROTASI_MS));
        continue;
      }
      return false;
    }
  }
  return false;
}

export const session = {
  accessToken: () => accessToken,

  simpan(pasangan: TokenPair) {
    accessToken = pasangan.access_token;
    hapusRtLama();
  },

  /** Semua 401 yang datang bersamaan menunggu promise yang sama (dalam tab), dan lock menjaga antartab. */
  refresh(): Promise<boolean> {
    if (!sedangRefresh) {
      const jalan = navigator.locks ? navigator.locks.request('siakad-refresh', refreshSekali) : refreshSekali();
      sedangRefresh = Promise.resolve(jalan).finally(() => {
        sedangRefresh = null;
      });
    }
    return sedangRefresh;
  },

  /** Hapus token lokal tanpa memanggil callback (dipakai logout yang disengaja). */
  bersihkan(siarkan = false) {
    accessToken = null;
    hapusRtLama();
    if (siarkan) siarkanLogout();
  },

  /** Sesi habis di luar kehendak user (refresh gagal): bersihkan, lalu beri tahu aplikasi. */
  berakhir() {
    session.bersihkan(false);
    saatBerakhir?.();
  },

  onBerakhir(fn: () => void) {
    saatBerakhir = fn;
  },
};

// Tab lain pada subdomain yang sama logout: tab ini ikut keluar segera.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (e) => {
    if (e.key === KUNCI_LOGOUT && accessToken) session.berakhir();
  });
}
