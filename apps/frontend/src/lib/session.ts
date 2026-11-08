import type { ApiResponse, TokenPair } from '@siakad/shared-types';
import axios from 'axios';

/**
 * Sesi (PLAN frontend §6.2-§6.3). Access token hanya di memori. Refresh token di localStorage supaya bertahan setelah reload
 * dan terbagi antartab pada subdomain yang sama. Refresh dirotasi server: refresh paralel membuat salah satunya gagal,
 * jadi satu Promise per tab dan satu lock antartab.
 */
const KUNCI_RT = 'siakad.rt';

let accessToken: string | null = null;
let sedangRefresh: Promise<boolean> | null = null;
let saatBerakhir: (() => void) | null = null;

function bacaRt(): string | null {
  try {
    return localStorage.getItem(KUNCI_RT);
  } catch {
    return null;
  }
}

function tulisRt(nilai: string | null) {
  try {
    if (nilai) localStorage.setItem(KUNCI_RT, nilai);
    else localStorage.removeItem(KUNCI_RT);
  } catch {
    // localStorage nonaktif: sesi hanya hidup sampai reload
  }
}

// Instans polos tanpa interceptor agar refresh tidak memicu refresh lagi.
const polos = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL });

async function refreshSekali(): Promise<boolean> {
  const rt = bacaRt(); // dibaca ulang di dalam lock: tab lain mungkin sudah merotasinya
  if (!rt) return false;
  try {
    const res = await polos.post<ApiResponse<TokenPair>>('/auth/refresh', { refresh_token: rt });
    const pasangan = res.data.data;
    if (!pasangan) return false;
    session.simpan(pasangan);
    return true;
  } catch {
    return false;
  }
}

export const session = {
  accessToken: () => accessToken,
  adaRefreshToken: () => bacaRt() !== null,

  simpan(pasangan: TokenPair) {
    accessToken = pasangan.access_token;
    tulisRt(pasangan.refresh_token);
  },

  refreshToken: bacaRt,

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
  bersihkan() {
    accessToken = null;
    tulisRt(null);
  },

  /** Sesi habis di luar kehendak user (refresh gagal): bersihkan, lalu beri tahu aplikasi. */
  berakhir() {
    session.bersihkan();
    saatBerakhir?.();
  },

  onBerakhir(fn: () => void) {
    saatBerakhir = fn;
  },
};

// Tab lain logout (refresh token dihapus): tab ini ikut keluar.
window.addEventListener('storage', (e) => {
  if (e.key === KUNCI_RT && e.newValue === null && accessToken) session.berakhir();
});
