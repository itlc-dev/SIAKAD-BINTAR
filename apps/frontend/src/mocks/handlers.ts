import type { ApiResponse, Siswa, SiswaDetail, SiswaOrtuRingkas } from '@siakad/shared-types';
import { http, HttpResponse } from 'msw';
import { akademikHandlers, anggotaRombelDari } from './akademik';
import { authHandlers, galat, ok, penggunaDari } from './auth';
import { masterHandlers } from './master';
import { userHandlers } from './users';
import { SISWA_DUMMY, type SiswaBaris } from './siswa';

const API = import.meta.env.VITE_API_BASE_URL;

// Salinan agar POST/DELETE terlihat di GET berikutnya. Hilang saat halaman dimuat ulang.
let siswa: SiswaBaris[] = [...SISWA_DUMMY];
const ekstra: Record<string, Partial<Siswa>> = {};
const orangTuaSiswa: Record<string, SiswaOrtuRingkas[]> = {};

// Field DTO backend (`siswa.dto.ts`). Mock menolak field lain 400 seperti `forbidNonWhitelisted` (BUG-002).
const UBAH_DTO = ['nis', 'nama_lengkap', 'nama_panggilan', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin', 'agama', 'alamat', 'kode_wilayah', 'no_hp', 'email', 'tahun_masuk', 'atribut_spesifik'];
function tolakAsing(b: Record<string, unknown>, dikenal: string[]) {
  const salah = Object.keys(b).filter((k) => !dikenal.includes(k)).map((f) => ({ field: f, message: `property ${f} should not exist` }));
  if (b.tahun_masuk !== undefined && (typeof b.tahun_masuk !== 'string' || !/^\d{4}$/.test(b.tahun_masuk))) salah.push({ field: 'tahun_masuk', message: 'tahun_masuk 4 digit' });
  return salah.length ? galat(400, 'Validasi gagal', salah) : null;
}

/** Bentuk `SiswaDetail` kontrak F2-03, termasuk `orang_tua` (BUG-001). */
function detailDari(s: SiswaBaris): SiswaDetail {
  return {
    id: s.id, id_user: `u-${s.id}`, nisn: s.nisn, nis: s.nis, nama_lengkap: s.nama_lengkap, nama_panggilan: null, tempat_lahir: 'Jakarta',
    tanggal_lahir: '2015-05-17', jenis_kelamin: s.jenis_kelamin, agama: 'ISLAM', alamat: null, kode_wilayah: null, no_hp: null, email: null,
    status_siswa: s.status_siswa, tahun_masuk: String(s.tahun_masuk), atribut_spesifik: {}, created_at: '2026-07-01T00:00:00.000Z',
    updated_at: '2026-07-01T00:00:00.000Z', ...ekstra[s.id], orang_tua: orangTuaSiswa[s.id] ?? [],
  };
}

export const handlers = [
  ...authHandlers,
  ...masterHandlers,
  ...akademikHandlers,
  ...userHandlers,

  // GET /siswa?page=&limit=&q= (ADM-05). SEMENTARA: bentuk respons menunggu F2-03.
  http.get(`${API}/siswa`, ({ request }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? 1);
    const limit = Number(url.searchParams.get('limit') ?? 20);
    // ADM-13: anggota satu rombel (SEMENTARA, belum ada di backend).
    const idRombel = url.searchParams.get('id_rombel');
    if (idRombel) return HttpResponse.json<ApiResponse<unknown>>({ success: true, message: 'OK', data: anggotaRombelDari(idRombel), meta: { page: 1, limit, total: anggotaRombelDari(idRombel).length, total_pages: 1 }, errors: null });
    // Mock meniru backend: parameter selain yang dikenal DTO ditolak 400, supaya `search` tidak lolos diam-diam lagi.
    const dikenal = new Set(['page', 'limit', 'q', 'id_rombel']);
    const asing = [...url.searchParams.keys()].filter((k) => !dikenal.has(k));
    if (asing.length) return galat(400, 'Validasi gagal', asing.map((f) => ({ field: f, message: `property ${f} should not exist` })));
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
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
    const b = (await request.json()) as Partial<Siswa> & Record<string, unknown>;
    const ditolak = tolakAsing(b, ['nisn', ...UBAH_DTO]);
    if (ditolak) return ditolak;
    if (b.nisn === '0000000000') return galat(409, 'Data sudah ada');
    if ((b.nama_lengkap ?? '').toUpperCase() === 'TOLAK') {
      return galat(400, 'Validasi gagal', [{ field: 'nama_lengkap', message: 'nama_lengkap tidak boleh memakai kata TOLAK' }]);
    }
    const baru: SiswaBaris = { id: crypto.randomUUID(), nis: b.nis ?? '', nisn: b.nisn ?? '', nama_lengkap: b.nama_lengkap ?? '', jenis_kelamin: b.jenis_kelamin ?? 'L', rombel: '-', tahun_masuk: Number(b.tahun_masuk ?? 2026), status_siswa: 'AKTIF', punya_akun: false };
    siswa = [baru, ...siswa];
    ekstra[baru.id] = b;
    return ok(detailDari(baru), 'OK', 201);
  }),

  // ADM-06 (SEMENTARA, menunggu F2-03): detail dan ubah. Field yang tidak ada di data dummy diisi nilai tetap.
  http.get(`${API}/siswa/:id`, ({ request, params }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const s = siswa.find((x) => x.id === params.id);
    return s ? ok(detailDari(s)) : galat(404, 'Data tidak ditemukan');
  }),
  http.patch(`${API}/siswa/:id`, async ({ request, params }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const lama = siswa.find((x) => x.id === params.id);
    if (!lama) return galat(404, 'Data tidak ditemukan');
    const b = (await request.json()) as Partial<Siswa> & Record<string, unknown>;
    const ditolak = tolakAsing(b, UBAH_DTO);
    if (ditolak) return ditolak;
    ekstra[lama.id] = { ...ekstra[lama.id], ...b };
    siswa = siswa.map((x) => (x.id === lama.id ? { ...x, nis: b.nis ?? x.nis, nama_lengkap: b.nama_lengkap ?? x.nama_lengkap } : x));
    return ok(detailDari(siswa.find((x) => x.id === lama.id) ?? lama));
  }),

  // Orang tua per siswa. Tidak ada GET: daftar ikut di `GET /siswa/:id` (BUG-001). PUT menggantikan seluruh daftar.
  http.put(`${API}/siswa/:id/orang-tua`, async ({ request, params }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const { orang_tua } = (await request.json()) as { orang_tua: { id_orang_tua: string; hubungan?: string | null; is_wali_utama?: boolean }[] };
    if (orang_tua.length > 0 && orang_tua.filter((o) => o.is_wali_utama).length !== 1) return galat(422, 'Harus ada tepat satu wali utama');
    orangTuaSiswa[String(params.id)] = orang_tua.map((o) => ({ id_orang_tua: o.id_orang_tua, nama_lengkap: `Orang tua ${o.id_orang_tua.slice(-3)}`, hubungan: o.hubungan ?? null, is_wali_utama: o.is_wali_utama ?? false }));
    return ok(null);
  }),

  // Import: berkas bernama *salah* mensimulasikan gagal seluruhnya dengan galat per baris; selain itu berhasil.
  http.post(`${API}/siswa/import`, async ({ request }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const form = await request.formData();
    const f = form.get('file');
    if (f instanceof File && /salah/i.test(f.name)) {
      return galat(400, 'Import gagal, tidak ada baris yang disimpan', [{ field: 'baris.12.nisn', message: 'NISN sudah dipakai' }, { field: 'baris.15.tanggal_lahir', message: 'Format tanggal YYYY-MM-DD' }]);
    }
    return ok({ baris_diimpor: 25 });
  }),
  http.post(`${API}/guru/import`, async ({ request }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    return ok({ baris_diimpor: 12 });
  }),

  http.get(`${API}/absensi/rekap`, ({ request }) => (penggunaDari(request) ? ok([{ bulan: 'Agustus 2026', hadir: 20, sakit: 1, izin: 0, alpha: 0 }, { bulan: 'September 2026', hadir: 19, sakit: 0, izin: 1, alpha: 1 }]) : galat(401, 'Unauthorized'))),
  http.get(`${API}/keuangan/tagihan`, ({ request }) => (penggunaDari(request) ? ok([{ tagihan: 'SPP Oktober 2026', jumlah: '350.000', status: 'LUNAS' }, { tagihan: 'SPP November 2026', jumlah: '350.000', status: 'BELUM' }]) : galat(401, 'Unauthorized'))),

  http.delete(`${API}/siswa/:id`, ({ request, params }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    if (!siswa.some((s) => s.id === params.id)) return galat(404, 'Data tidak ditemukan');
    siswa = siswa.filter((s) => s.id !== params.id);
    return ok(null);
  }),
];
