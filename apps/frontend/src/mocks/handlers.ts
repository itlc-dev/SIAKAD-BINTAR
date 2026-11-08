import type { ApiResponse } from '@siakad/shared-types';
import { http, HttpResponse } from 'msw';
import { akademikHandlers, anggotaRombelDari } from './akademik';
import { authHandlers, galat, ok, penggunaDari } from './auth';
import { masterHandlers } from './master';
import { SISWA_DUMMY, type SiswaBaris } from './siswa';

const API = import.meta.env.VITE_API_BASE_URL;

// Salinan agar POST/DELETE terlihat di GET berikutnya. Hilang saat halaman dimuat ulang.
let siswa: SiswaBaris[] = [...SISWA_DUMMY];

export const handlers = [
  ...authHandlers,
  ...masterHandlers,
  ...akademikHandlers,

  // GET /siswa?page=&limit=&search= (ADM-05). SEMENTARA: bentuk respons menunggu F2-03.
  http.get(`${API}/siswa`, ({ request }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? 1);
    const limit = Number(url.searchParams.get('limit') ?? 20);
    // ADM-13: anggota satu rombel (SEMENTARA, belum ada di backend).
    const idRombel = url.searchParams.get('id_rombel');
    if (idRombel) return HttpResponse.json<ApiResponse<unknown>>({ success: true, message: 'OK', data: anggotaRombelDari(idRombel), meta: { page: 1, limit, total: anggotaRombelDari(idRombel).length, total_pages: 1 }, errors: null });
    const q = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    const cocok = q ? siswa.filter((s) => [s.nama_lengkap, s.nis, s.nisn].some((v) => v.toLowerCase().includes(q))) : siswa;
    const body: ApiResponse<unknown> = {
      success: true,
      message: 'OK',
      data: cocok.slice((page - 1) * limit, page * limit),
      meta: { page, limit, total: cocok.length, total_pages: Math.ceil(cocok.length / limit) },
      errors: null,
    };
    return HttpResponse.json(body);
  }),

  // POST /siswa. NISN 0000000000 mensimulasikan 409; nama "TOLAK" mensimulasikan 400 dengan errors[] per field.
  http.post(`${API}/siswa`, async ({ request }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const b = (await request.json()) as Omit<SiswaBaris, 'id' | 'rombel' | 'status_siswa' | 'punya_akun'>;
    if (b.nisn === '0000000000') return galat(409, 'Data sudah ada');
    if (b.nama_lengkap.toUpperCase() === 'TOLAK') {
      return galat(400, 'Validasi gagal', [{ field: 'nama_lengkap', message: 'nama_lengkap tidak boleh memakai kata TOLAK' }]);
    }
    const baru: SiswaBaris = { ...b, id: crypto.randomUUID(), rombel: '-', status_siswa: 'AKTIF', punya_akun: false };
    siswa = [baru, ...siswa];
    return ok(baru, 'OK', 201);
  }),

  http.delete(`${API}/siswa/:id`, ({ request, params }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    if (!siswa.some((s) => s.id === params.id)) return galat(404, 'Data tidak ditemukan');
    siswa = siswa.filter((s) => s.id !== params.id);
    return ok(null);
  }),
];
