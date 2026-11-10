import type { ApiResponse } from '@siakad/shared-types';
import { http, HttpResponse } from 'msw';
import type { Guru, Kategori, Kelas, OrangTua, Ruangan, Staf } from '../features/master/tipe';
import { galat, ok, penggunaDari } from './auth';
import { paramAsing } from './param';

/**
 * Mock data master untuk F2-08 (hanya dev). Data dummy, bukan data asli. Status hilang saat halaman dimuat ulang.
 * Bentuk respons mengikuti kontrak di PR #114 (ruangan) dan PR #123 (kelas); sisanya SEMENTARA sampai backend-nya ada.
 */
const API = import.meta.env.VITE_API_BASE_URL;
const uuid = (awalan: string, i: number) => `${awalan}-0000-4000-8000-${String(i).padStart(12, '0')}`;
const NAMA = ['Ahmad Fauzi', 'Budi Hartono', 'Citra Ayu', 'Dewi Anggraini', 'Eko Prasetyo', 'Fitri Handayani', 'Gunawan Setiadi',
  'Hesti Rahmawati', 'Irfan Maulana', 'Juwita Sari', 'Khoirul Anam', 'Lestari Wulandari', 'Mulyadi Santoso', 'Nurul Hidayah'];

export function halamanOk<T>(semua: T[], request: Request) {
  const url = new URL(request.url);
  const page = Number(url.searchParams.get('page') ?? 1);
  const limit = Number(url.searchParams.get('limit') ?? 20);
  const body: ApiResponse<unknown> = {
    success: true,
    message: 'OK',
    data: semua.slice((page - 1) * limit, page * limit),
    meta: { page, limit, total: semua.length, total_pages: Math.ceil(semua.length / limit) },
    errors: null,
  };
  return HttpResponse.json(body);
}

export interface OpsiCrud<T extends { id: string }> {
  path: string;
  data: T[];
  /** Nama parameter cari dan teks yang dicari. */
  cari?: { param: string; teks: (b: T) => string[] };
  filter?: { param: string; cocok: (b: T, nilai: string) => boolean };
  /** Parameter lain yang diterima backend tetapi belum disaring mock. Parameter di luar `page`, `limit`, `cari`, `filter`, dan ini dijawab 400. */
  paramLain?: string[];
  /** Mengembalikan baris baru, atau Response galat. */
  buat: (body: Record<string, unknown>, semua: T[]) => T | Response;
  ubah?: (lama: T, body: Record<string, unknown>) => T;
  hapus?: boolean;
}

/** GET/POST (dan PATCH/DELETE bila diminta) untuk satu koleksi. Semua membutuhkan token mock yang valid. */
export function crud<T extends { id: string }>(o: OpsiCrud<T>) {
  let semua = [...o.data];
  const daftar = [
    http.get(`${API}${o.path}`, ({ request }) => {
      if (!penggunaDari(request)) return galat(401, 'Unauthorized');
      const url = new URL(request.url);
      const asing = paramAsing(url.searchParams, ['page', 'limit', ...(o.cari ? [o.cari.param] : []), ...(o.filter ? [o.filter.param] : []), ...(o.paramLain ?? [])]);
      if (asing.length) return galat(400, 'Validasi gagal', asing.map((f) => ({ field: f, message: `property ${f} should not exist` })));
      let hasil = semua;
      const q = (o.cari ? (url.searchParams.get(o.cari.param) ?? '') : '').trim().toLowerCase();
      if (o.cari && q) hasil = hasil.filter((b) => o.cari!.teks(b).some((t) => t.toLowerCase().includes(q)));
      const f = o.filter ? url.searchParams.get(o.filter.param) : null;
      if (o.filter && f) hasil = hasil.filter((b) => o.filter!.cocok(b, f));
      return halamanOk(hasil, request);
    }),
    http.post(`${API}${o.path}`, async ({ request }) => {
      if (!penggunaDari(request)) return galat(401, 'Unauthorized');
      const baru = o.buat((await request.json()) as Record<string, unknown>, semua);
      if (baru instanceof Response) return baru;
      semua = [baru, ...semua];
      return ok(baru, 'OK', 201);
    }),
  ];
  if (o.ubah) {
    daftar.push(
      http.patch(`${API}${o.path}/:id`, async ({ request, params }) => {
        if (!penggunaDari(request)) return galat(401, 'Unauthorized');
        const lama = semua.find((b) => b.id === params.id);
        if (!lama) return galat(404, 'Data tidak ditemukan');
        const baru = o.ubah!(lama, (await request.json()) as Record<string, unknown>);
        semua = semua.map((b) => (b.id === baru.id ? baru : b));
        return ok(baru);
      }),
    );
  }
  if (o.hapus) {
    daftar.push(
      http.delete(`${API}${o.path}/:id`, ({ request, params }) => {
        if (!penggunaDari(request)) return galat(401, 'Unauthorized');
        if (!semua.some((b) => b.id === params.id)) return galat(404, 'Data tidak ditemukan');
        semua = semua.filter((b) => b.id !== params.id);
        return ok(null);
      }),
    );
  }
  return daftar;
}

export const wajib = (b: Record<string, unknown>, field: string) => typeof b[field] === 'string' && (b[field] as string).trim() !== '';
export const galatField = (field: string, message: string) => galat(400, 'Validasi gagal', [{ field, message }]);
export const str = (v: unknown) => (typeof v === 'string' ? v : null);

// ---- Guru, staf, orang tua ----
const GURU: Guru[] = Array.from({ length: 24 }, (_, i) => ({
  id: uuid('20000000', i + 1),
  nip: i % 4 === 3 ? null : `1985${String(10000000 + i * 113)}`,
  nuptk: i % 3 === 0 ? `55${String(10000000 + i * 71)}` : null,
  nama_lengkap: `${NAMA[i % NAMA.length]} ${i + 1}`,
  jabatan: i % 5 === 0 ? 'Wali Kelas' : 'Guru Mapel',
  status_kepegawaian: ['PNS', 'GTY', 'GTT', 'HONORER'][i % 4] ?? 'GTT',
  no_hp: `0812${String(30000000 + i * 91)}`,
  email: null,
  is_active: i % 9 !== 8,
  punya_akun: i % 3 !== 0,
}));

const STAF: Staf[] = Array.from({ length: 8 }, (_, i) => ({
  id: uuid('21000000', i + 1),
  nip: null,
  nama_lengkap: `${NAMA[(i + 3) % NAMA.length]} ${i + 1}`,
  jabatan: i % 2 === 0 ? 'Staf TU' : 'Operator',
  bagian: ['Tata Usaha', 'Keuangan', 'Perpustakaan', 'Sarpras'][i % 4] ?? null,
  status_kepegawaian: i % 3 === 0 ? 'GTY' : 'HONORER',
  no_hp: `0813${String(40000000 + i * 57)}`,
  is_active: true,
}));

const ORTU: OrangTua[] = Array.from({ length: 31 }, (_, i) => ({
  id: uuid('22000000', i + 1),
  nama_lengkap: `${NAMA[(i + 5) % NAMA.length]} ${i + 1}`,
  hubungan: ['AYAH', 'IBU', 'WALI'][i % 3] ?? 'WALI',
  nik: `3201${String(100000000000 + i * 7919)}`,
  pekerjaan: i % 2 === 0 ? 'Wiraswasta' : 'Karyawan Swasta',
  no_hp: `0856${String(50000000 + i * 43)}`,
  email: null,
  alamat: 'Jl. Contoh No. 1',
  penghasilan_bulanan: 3000000 + i * 100000,
  jumlah_anak: (i % 3) + 1,
  punya_akun: i % 4 !== 0,
}));

const cocokNama = (b: { nama_lengkap: string }) => b.nama_lengkap;

// ---- Ruangan, kategori ----
const RUANGAN: Ruangan[] = [
  ['R-101', 'Ruang Kelas 1A', 'Kelas', 32, '1'], ['R-102', 'Ruang Kelas 1B', 'Kelas', 32, '1'], ['R-201', 'Ruang Kelas 2A', 'Kelas', 30, '2'],
  ['R-202', 'Ruang Kelas 2B', 'Kelas', 30, '2'], ['LAB-IPA', 'Laboratorium IPA', 'Laboratorium', 36, '1'], ['LAB-KOM', 'Laboratorium Komputer', 'Laboratorium', 40, '2'],
  ['PERPUS', 'Perpustakaan', 'Perpustakaan', 50, '1'], ['AULA', 'Aula Serbaguna', 'Aula', 200, '1'],
].map(([kode_ruangan, nama_ruangan, jenis_ruangan, kapasitas, lantai], i) => ({
  id: uuid('30000000', i + 1),
  kode_ruangan: String(kode_ruangan),
  nama_ruangan: String(nama_ruangan),
  jenis_ruangan: String(jenis_ruangan),
  kapasitas: Number(kapasitas),
  lantai: String(lantai),
  kondisi: 'Baik',
}));

const KATEGORI: Kategori[] = [['MEB', 'Meubelair'], ['ELK', 'Elektronik'], ['ALT', 'Alat Peraga'], ['KND', 'Kendaraan']].map(([k, n], i) => ({
  id: uuid('31000000', i + 1),
  kode_kategori: String(k),
  nama_kategori: String(n),
}));

// ---- Kelas (ADM-11). Jenjang mock: SD (tingkat 1-6), cukup untuk uji. ----
export const KELAS_MOCK: Kelas[] = Array.from({ length: 12 }, (_, i) => {
  const tingkat = String((i % 6) + 1);
  return {
    id: uuid('40000000', i + 1),
    id_ruangan: RUANGAN[i % 4]?.id ?? null,
    nama_kelas: `${tingkat}${i < 6 ? 'A' : 'B'}`,
    tingkat,
    fase: ['A', 'A', 'B', 'B', 'C', 'C'][i % 6] ?? null,
    program_keahlian: null,
    kapasitas: 30,
    is_active: i !== 11,
  };
});

export const masterHandlers = [
  ...crud<Guru>({
    path: '/guru',
    data: GURU,
    cari: { param: 'q', teks: (g) => [g.nama_lengkap, g.nip ?? '', g.nuptk ?? ''] },
    buat: (b) => {
      if (!wajib(b, 'nama_lengkap')) return galatField('nama_lengkap', 'nama_lengkap tidak boleh kosong');
      if (str(b.nama_lengkap)?.toUpperCase() === 'TOLAK') return galatField('nama_lengkap', 'nama_lengkap tidak boleh memakai kata TOLAK');
      return {
        id: crypto.randomUUID(), nip: str(b.nip), nuptk: str(b.nuptk), nama_lengkap: String(b.nama_lengkap), jabatan: str(b.jabatan),
        status_kepegawaian: String(b.status_kepegawaian ?? 'GTT'), no_hp: str(b.no_hp), email: str(b.email), is_active: b.is_active !== false, punya_akun: false,
      };
    },
    ubah: (lama, b) => ({ ...lama, ...b }) as Guru,
    hapus: true,
  }),
  ...crud<Staf>({
    path: '/staf',
    data: STAF,
    cari: { param: 'q', teks: (s) => [cocokNama(s), s.nip ?? ''] },
    buat: (b) =>
      wajib(b, 'nama_lengkap')
        ? { id: crypto.randomUUID(), nip: str(b.nip), nama_lengkap: String(b.nama_lengkap), jabatan: str(b.jabatan), bagian: str(b.bagian),
            status_kepegawaian: String(b.status_kepegawaian ?? 'HONORER'), no_hp: str(b.no_hp), is_active: b.is_active !== false }
        : galatField('nama_lengkap', 'nama_lengkap tidak boleh kosong'),
    ubah: (lama, b) => ({ ...lama, ...b }) as Staf,
    hapus: true,
  }),
  ...crud<OrangTua>({
    path: '/orang-tua',
    data: ORTU,
    cari: { param: 'q', teks: (o) => [o.nama_lengkap, o.no_hp] },
    buat: (b) => {
      if (!wajib(b, 'nama_lengkap')) return galatField('nama_lengkap', 'nama_lengkap tidak boleh kosong');
      const nik = str(b.nik);
      if (nik && !/^\d{16}$/.test(nik)) return galatField('nik', 'nik harus 16 digit angka');
      return {
        id: crypto.randomUUID(), nama_lengkap: String(b.nama_lengkap), hubungan: String(b.hubungan ?? 'WALI'), nik, pekerjaan: str(b.pekerjaan),
        no_hp: String(b.no_hp ?? ''), email: str(b.email), alamat: str(b.alamat),
        penghasilan_bulanan: typeof b.penghasilan_bulanan === 'number' ? b.penghasilan_bulanan : null, jumlah_anak: 0, punya_akun: false,
      };
    },
    ubah: (lama, b) => ({ ...lama, ...b }) as OrangTua,
    hapus: true,
  }),
  // PR #114: GET/POST /inventaris/ruangan. Kode ganda dijawab 409.
  ...crud<Ruangan>({
    path: '/inventaris/ruangan',
    data: RUANGAN,
    cari: { param: 'q', teks: (r) => [r.kode_ruangan, r.nama_ruangan] },
    filter: { param: 'jenis_ruangan', cocok: (r, v) => r.jenis_ruangan === v },
    buat: (b, semua) => {
      if (semua.some((r) => r.kode_ruangan.toLowerCase() === String(b.kode_ruangan ?? '').toLowerCase())) return galat(409, 'Kode ruangan sudah dipakai');
      return {
        id: crypto.randomUUID(), kode_ruangan: String(b.kode_ruangan), nama_ruangan: String(b.nama_ruangan), jenis_ruangan: str(b.jenis_ruangan),
        kapasitas: typeof b.kapasitas === 'number' ? b.kapasitas : null, lantai: str(b.lantai), kondisi: str(b.kondisi),
      };
    },
  }),
  ...crud<Kategori>({
    path: '/inventaris/kategori',
    data: KATEGORI,
    cari: { param: 'q', teks: (k) => [k.kode_kategori, k.nama_kategori] },
    buat: (b, semua) =>
      semua.some((k) => k.kode_kategori.toLowerCase() === String(b.kode_kategori ?? '').toLowerCase())
        ? galat(409, 'Kode kategori sudah dipakai')
        : { id: crypto.randomUUID(), kode_kategori: String(b.kode_kategori), nama_kategori: String(b.nama_kategori) },
  }),
  // PR #123: kelas. `tingkat` dan `program_keahlian` tidak bisa diubah lewat PATCH.
  ...crud<Kelas>({
    path: '/kelas',
    data: KELAS_MOCK,
    cari: { param: 'q', teks: (k) => [k.nama_kelas] },
    filter: { param: 'tingkat', cocok: (k, v) => k.tingkat === v },
    buat: (b, semua) => {
      if (semua.some((k) => k.nama_kelas.toLowerCase() === String(b.nama_kelas ?? '').toLowerCase())) return galat(409, 'Data sudah ada');
      return {
        id: crypto.randomUUID(), id_ruangan: str(b.id_ruangan), nama_kelas: String(b.nama_kelas), tingkat: String(b.tingkat), fase: str(b.fase),
        program_keahlian: str(b.program_keahlian), kapasitas: typeof b.kapasitas === 'number' ? b.kapasitas : null, is_active: true,
      };
    },
    ubah: (lama, b) => ({
      ...lama,
      nama_kelas: typeof b.nama_kelas === 'string' ? b.nama_kelas : lama.nama_kelas,
      fase: typeof b.fase === 'string' ? b.fase : lama.fase,
      kapasitas: typeof b.kapasitas === 'number' ? b.kapasitas : lama.kapasitas,
      id_ruangan: typeof b.id_ruangan === 'string' ? b.id_ruangan : lama.id_ruangan,
      is_active: typeof b.is_active === 'boolean' ? b.is_active : lama.is_active,
    }),
    hapus: true,
  }),
];
