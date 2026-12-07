import axios, { type AxiosError, type AxiosRequestConfig } from 'axios';
import type { ApiFieldError, ApiMeta, ApiResponse, Jenjang, KodeGalat } from '@siakad/shared-types';
import { host } from '../app/host';
import { session } from './session';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Override X-Jenjang (PLAN §4.3). undefined = ikut host, null = jangan kirim. */
    jenjang?: Jenjang | null;
    _diulang?: boolean;
  }
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly errors: ApiFieldError[] | null,
    /** Kode mesin dari envelope (`KODE_GALAT_LIST`), mis. `SANDI_HARUS_DIGANTI`. */
    readonly kode: KodeGalat | null = null,
  ) {
    super(message);
  }
}

/** T2-08: dipanggil saat server menjawab 403 `SANDI_HARUS_DIGANTI` (token terbatas). Didaftarkan oleh store sesi. */
let saatSandiHarusDiganti: (() => void) | null = null;
export function onSandiHarusDiganti(fn: () => void) {
  saatSandiHarusDiganti = fn;
}

const TANPA_REFRESH = ['/auth/login', '/auth/refresh'];

export const http = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL, withCredentials: true, timeout: 30_000 });

http.interceptors.request.use((config) => {
  const jenjang = config.jenjang !== undefined ? config.jenjang : host.jenjang;
  if (jenjang) config.headers.set('X-Jenjang', jenjang);
  const token = session.accessToken();
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

/** Body error berupa Blob saat responseType 'blob' (PLAN §6.4): bacakan dulu agar message server tetap tampil. */
async function bodyError(data: unknown): Promise<ApiResponse<null> | undefined> {
  if (data instanceof Blob) {
    try {
      return JSON.parse(await data.text()) as ApiResponse<null>;
    } catch {
      return undefined;
    }
  }
  return data as ApiResponse<null> | undefined;
}

http.interceptors.response.use(undefined, async (err: AxiosError<ApiResponse<null>>) => {
  const config = err.config;
  if (err.response?.status === 401 && config && !config._diulang && !TANPA_REFRESH.includes(config.url ?? '')) {
    config._diulang = true;
    if (await session.refresh()) return http(config);
    session.berakhir();
  }
  const body = await bodyError(err.response?.data);
  if (body?.kode === 'SANDI_HARUS_DIGANTI') saatSandiHarusDiganti?.();
  const pesanBawaan = err.code === 'ECONNABORTED' ? 'Waktu permintaan habis, coba lagi' : 'Tidak dapat terhubung ke server';
  throw new ApiError(err.response?.status ?? 0, body?.message ?? pesanBawaan, body?.errors ?? null, body?.kode ?? null);
});

export interface Hasil<T> {
  data: T;
  meta: ApiMeta | null;
  message: string;
}

async function buka<T>(promise: Promise<{ data: ApiResponse<T> }>): Promise<Hasil<T>> {
  const res = await promise;
  return { data: res.data.data as T, meta: res.data.meta, message: res.data.message };
}

export const ambil = <T>(url: string, config?: AxiosRequestConfig) => buka<T>(http.get(url, config));
export const kirim = <T>(url: string, body?: unknown, config?: AxiosRequestConfig) => buka<T>(http.post(url, body, config));
export const ubah = <T>(url: string, body?: unknown, config?: AxiosRequestConfig) => buka<T>(http.patch(url, body, config));
export const hapus = <T>(url: string, config?: AxiosRequestConfig) => buka<T>(http.delete(url, config));
/** PUT: mengganti seluruh daftar (mis. `/rombel/:id/siswa`, `/siswa/:id/orang-tua`). */
export const taruh = <T>(url: string, body?: unknown, config?: AxiosRequestConfig) => buka<T>(http.put(url, body, config));
