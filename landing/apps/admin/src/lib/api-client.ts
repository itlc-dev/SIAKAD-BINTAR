import axios, { type AxiosError, type AxiosRequestConfig } from 'axios';
import type { ApiFieldError, ApiMeta, ApiResponse, LoginResponse } from '@bintar-cms/types';

export const REFRESH_STORAGE_KEY = 'bintar.cms.rt';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly errors: ApiFieldError[] | null,
  ) {
    super(message);
  }
}

let accessTokenMem: string | null = null;
let refreshPromise: Promise<boolean> | null = null;
let onSesiBerakhir: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessTokenMem = token;
}

export function getAccessToken(): string | null {
  return accessTokenMem;
}

export function setOnSesiBerakhir(cb: (() => void) | null): void {
  onSesiBerakhir = cb;
}

const baseURL = import.meta.env.DEV ? import.meta.env.VITE_CMS_API_BASE_URL || '/api/v1' : '/api/v1';

export const http = axios.create({ baseURL });

const TANPA_REFRESH = ['/auth/login', '/auth/refresh'];

export async function refreshSesi(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const rt = localStorage.getItem(REFRESH_STORAGE_KEY);
    if (!rt) return false;
    try {
      const res = await axios.post<ApiResponse<LoginResponse>>(`${baseURL}/auth/refresh`, {
        refresh_token: rt,
      });
      const data = res.data.data;
      accessTokenMem = data.access_token;
      localStorage.setItem(REFRESH_STORAGE_KEY, data.refresh_token);
      return true;
    } catch {
      accessTokenMem = null;
      localStorage.removeItem(REFRESH_STORAGE_KEY);
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

http.interceptors.request.use((config) => {
  if (accessTokenMem) {
    config.headers.set('Authorization', `Bearer ${accessTokenMem}`);
  }
  return config;
});

interface RetryConfig extends AxiosRequestConfig {
  _diulang?: boolean;
}

http.interceptors.response.use(undefined, async (err: AxiosError<ApiResponse<null>>) => {
  const config = err.config as RetryConfig | undefined;
  if (
    err.response?.status === 401 &&
    config &&
    !config._diulang &&
    !TANPA_REFRESH.includes(config.url ?? '')
  ) {
    config._diulang = true;
    if (await refreshSesi()) return http(config);
    accessTokenMem = null;
    localStorage.removeItem(REFRESH_STORAGE_KEY);
    onSesiBerakhir?.();
  }
  const body = err.response?.data;
  throw new ApiError(
    err.response?.status ?? 0,
    body?.message ?? 'Tidak dapat terhubung ke server',
    body?.errors ?? null,
  );
});

export async function ambil<T>(url: string, config?: AxiosRequestConfig) {
  const res = await http.get<ApiResponse<T>>(url, config);
  return {
    data: res.data.data as T,
    meta: res.data.meta as ApiMeta | null,
    message: res.data.message,
  };
}

export async function kirim<T>(url: string, body?: unknown, config?: AxiosRequestConfig) {
  const res = await http.post<ApiResponse<T>>(url, body, config);
  return { data: res.data.data as T, message: res.data.message };
}

export async function ubah<T>(url: string, body?: unknown, config?: AxiosRequestConfig) {
  const res = await http.patch<ApiResponse<T>>(url, body, config);
  return { data: res.data.data as T, message: res.data.message };
}

export async function hapus(url: string, config?: AxiosRequestConfig) {
  const res = await http.delete<ApiResponse<null>>(url, config);
  return { message: res.data.message };
}
