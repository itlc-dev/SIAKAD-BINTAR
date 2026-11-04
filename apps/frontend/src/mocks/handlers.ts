import type { ApiResponse } from '@siakad/shared-types';
import { http, HttpResponse } from 'msw';
import { SISWA_DUMMY, type SiswaBaris } from './siswa';

const API = import.meta.env.VITE_API_BASE_URL;

export const handlers = [
  // GET /siswa?page=&limit=&search= (ADM-05). SEMENTARA: bentuk respons menunggu F2-03.
  http.get(`${API}/siswa`, ({ request }) => {
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? 1);
    const limit = Number(url.searchParams.get('limit') ?? 20);
    const q = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    const cocok = q ? SISWA_DUMMY.filter((s) => [s.nama_lengkap, s.nis, s.nisn].some((v) => v.toLowerCase().includes(q))) : SISWA_DUMMY;
    const body: ApiResponse<SiswaBaris[]> = {
      success: true,
      message: 'OK',
      data: cocok.slice((page - 1) * limit, page * limit),
      meta: { page, limit, total: cocok.length, total_pages: Math.ceil(cocok.length / limit) },
      errors: null,
    };
    return HttpResponse.json(body);
  }),
];
