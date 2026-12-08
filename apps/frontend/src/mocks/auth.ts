import type { ApiResponse, AuthMe, LoginRequest, LoginResponse, RefreshRequest, TokenPair } from '@siakad/shared-types';
import { http, HttpResponse } from 'msw';

/**
 * Mock /auth/* mengikuti `packages/shared-types/src/auth.ts` dan pesan backend nyata (`modules/auth`). Hanya dev.
 * Akun dummy, semuanya berpassword `rahasia123`:
 *   superadmin  SUPER_ADMIN global (5 jenjang)     adminsd  ADMIN_JENJANG SD
 *   gurusd      GURU SD (hanya lihat)              gurusmp  GURU SMP (salah jenjang di host SD)
 *   ortusd      ORANG_TUA SD (belum ada halaman)   limit    selalu 429 (uji hitung mundur)
 */
const API = import.meta.env.VITE_API_BASE_URL;
const PASSWORD = 'rahasia123';
const SEMUA = ['SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM', 'DEMO'] as const;

const AKUN: Record<string, AuthMe> = {
  superadmin: { id: '10000000-0000-4000-8000-000000000001', username: 'superadmin', nama_lengkap: 'Super Admin Dummy', email: 'superadmin@example.test', avatar_url: null, roles: [{ role: 'SUPER_ADMIN', jenjang: null }], jenjang: [...SEMUA], must_change_password: false },
  yayasan: { id: '10000000-0000-4000-8000-000000000006', username: 'yayasan', nama_lengkap: 'Pengurus Yayasan Dummy', email: 'yayasan@example.test', avatar_url: null, roles: [{ role: 'YAYASAN', jenjang: null }], jenjang: [], must_change_password: false },
  adminsd: { id: '10000000-0000-4000-8000-000000000002', username: 'adminsd', nama_lengkap: 'Admin SD Dummy', email: 'adminsd@example.test', avatar_url: null, roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }], jenjang: ['SD'], must_change_password: false },
  gurusd: { id: '10000000-0000-4000-8000-000000000003', username: 'gurusd', nama_lengkap: 'Guru SD Dummy', email: 'gurusd@example.test', avatar_url: null, roles: [{ role: 'GURU', jenjang: 'SD' }], jenjang: ['SD'], must_change_password: false },
  gurusmp: { id: '10000000-0000-4000-8000-000000000004', username: 'gurusmp', nama_lengkap: 'Guru SMP Dummy', email: 'gurusmp@example.test', avatar_url: null, roles: [{ role: 'GURU', jenjang: 'SMP' }], jenjang: ['SMP'], must_change_password: false },
  ortusd: { id: '10000000-0000-4000-8000-000000000005', username: 'ortusd', nama_lengkap: 'Orang Tua Dummy', email: null, avatar_url: null, roles: [{ role: 'ORANG_TUA', jenjang: 'SD' }], jenjang: ['SD'], must_change_password: false },
};

// Handler MSW berjalan di dalam halaman, jadi status mock hilang saat reload. Refresh token harus selamat dari reload
// (PUB-01: "reload setelah login tetap masuk"), maka disimpan di localStorage.
const KUNCI_MOCK = 'mock.auth';
interface StatusMock { urut: number; aktif: Record<string, string>; pakai: string[]; cookieRt?: string | null }

function baca(): StatusMock {
  try {
    return JSON.parse(localStorage.getItem(KUNCI_MOCK) ?? '') as StatusMock;
  } catch {
    return { urut: 0, aktif: {}, pakai: [], cookieRt: null };
  }
}
const tulis = (s: StatusMock) => localStorage.setItem(KUNCI_MOCK, JSON.stringify(s));

function terbitkan(username: string): TokenPair {
  const s = baca();
  s.urut += 1;
  const refresh_token = `mock-refresh-${username}-${s.urut}`;
  s.aktif[refresh_token] = username;
  s.cookieRt = refresh_token;
  tulis(s);
  return { access_token: `mock-access-${username}-${s.urut}`, refresh_token, expires_in: 900 };
}

// Semua balasan bertipe ApiResponse<unknown> supaya resolver MSW menyatukan tipe body-nya.
export const galat = (status: number, message: string, errors: ApiResponse<unknown>['errors'] = null) =>
  HttpResponse.json<ApiResponse<unknown>>({ success: false, message, data: null, meta: null, errors }, { status });

export const ok = (data: unknown, message = 'OK', status = 200) =>
  HttpResponse.json<ApiResponse<unknown>>({ success: true, message, data, meta: null, errors: null }, { status });

/** Pengguna dari header Authorization, atau null bila token tidak dikenal. Dipakai handler lain lewat `penggunaDari`. */
export function penggunaDari(request: Request): AuthMe | null {
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  const m = token.match(/^mock-access-(.+)-\d+$/);
  return m ? (AKUN[m[1]] ?? null) : null;
}

export const authHandlers = [
  http.post(`${API}/auth/login`, async ({ request }) => {
    const { username, password } = (await request.json()) as LoginRequest;
    if (username === 'limit') return galat(429, 'Terlalu banyak percobaan login. Coba lagi satu menit lagi');
    const akun = AKUN[username];
    if (!akun || password !== PASSWORD) return galat(401, 'Username atau kata sandi salah');
    const hasil: LoginResponse = { ...terbitkan(username), user: akun };
    return ok(hasil, 'Login berhasil');
  }),

  // Rotasi: token lama langsung tidak berlaku, dipakai lagi → 401 (sama dengan backend).
  // Mendukung mode SSO cookie (body kosong `{}`) dengan menyimulasikan cookie di `s.cookieRt`.
  http.post(`${API}/auth/refresh`, async ({ request }) => {
    const body = (await request.json().catch(() => ({}))) as RefreshRequest;
    const s = baca();
    const refresh_token = body.refresh_token ?? s.cookieRt ?? '';
    if (!refresh_token) return galat(400, 'Validasi gagal', [{ field: 'refresh_token', message: 'refresh_token wajib diisi' }]);
    if (s.pakai.includes(refresh_token)) {
      s.cookieRt = null;
      tulis(s);
      return galat(401, 'Refresh token sudah dipakai. Silakan login ulang');
    }
    const username = s.aktif[refresh_token];
    if (!username) {
      s.cookieRt = null;
      tulis(s);
      return galat(401, 'Refresh token tidak valid');
    }
    delete s.aktif[refresh_token];
    s.pakai.push(refresh_token);
    tulis(s);
    return ok(terbitkan(username));
  }),

  http.get(`${API}/auth/me`, ({ request }) => {
    const me = penggunaDari(request);
    return me ? ok(me) : galat(401, 'Unauthorized');
  }),

  http.post(`${API}/auth/logout`, async ({ request }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const body = (await request.json().catch(() => ({}))) as RefreshRequest;
    const s = baca();
    const refresh_token = body.refresh_token ?? s.cookieRt;
    if (refresh_token) delete s.aktif[refresh_token];
    s.cookieRt = null;
    tulis(s);
    return ok(null, 'Logout berhasil');
  }),
];
