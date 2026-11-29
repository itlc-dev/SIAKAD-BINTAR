import { faseUntukTingkat, type ApiResponse, type Guru, type OrangTua, type Staf, type TemplateKelas } from '@siakad/shared-types';
import { http, HttpResponse } from 'msw';
import type { Kategori, Kelas, Ruangan } from '../features/master/tipe';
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
  /** Mengembalikan baris baru, atau Response galat (mis. field di luar DTO). */
  ubah?: (lama: T, body: Record<string, unknown>) => T | Response;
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
        if (baru instanceof Response) return baru;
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

/** Meniru `forbidNonWhitelisted`: field di luar DTO ditolak 400 `property X should not exist`. */
export function bodyAsing(b: Record<string, unknown>, dikenal: readonly string[]): Response | null {
  const salah = Object.keys(b).filter((k) => !dikenal.includes(k)).map((f) => ({ field: f, message: `property ${f} should not exist` }));
  return salah.length ? galat(400, 'Validasi gagal', salah) : null;
}

const POLA_USERNAME = /^[a-z0-9][a-z0-9._-]{2,49}$/;
const WAKTU = '2026-07-01T00:00:00.000Z';

// ---- Guru, staf, orang tua (bentuk `Guru`, `Staf`, `OrangTua` dari shared-types) ----
const GURU: Guru[] = Array.from({ length: 24 }, (_, i) => ({
  id: uuid('20000000', i + 1),
  id_user: uuid('29000000', i + 1),
  username: `guru${i + 1}`,
  nip: i % 4 === 3 ? null : `1985${String(10000000 + i * 113)}`,
  nuptk: i % 3 === 0 ? `55${String(10000000 + i * 71)}` : null,
  nama_lengkap: `${NAMA[i % NAMA.length]} ${i + 1}`,
  tempat_lahir: null,
  tanggal_lahir: null,
  jenis_kelamin: null,
  agama: null,
  pendidikan_terakhir: null,
  jabatan: i % 5 === 0 ? 'Wali Kelas' : 'Guru Mapel',
  status_kepegawaian: ['PNS', 'GTY', 'GTT', 'HONORER'][i % 4] ?? 'GTT',
  no_hp: `0812${String(30000000 + i * 91)}`,
  email: null,
  fase: i % 3 === 0 ? ['C', 'D'] : i % 3 === 1 ? ['D'] : [],
  is_active: i % 9 !== 8,
  created_at: WAKTU,
  updated_at: WAKTU,
}));

const STAF: Staf[] = Array.from({ length: 8 }, (_, i) => ({
  id: uuid('21000000', i + 1),
  id_user: uuid('28000000', i + 1),
  username: `staf${i + 1}`,
  email: null,
  nip: null,
  nama_lengkap: `${NAMA[(i + 3) % NAMA.length]} ${i + 1}`,
  jabatan: i % 2 === 0 ? 'Staf TU' : 'Operator',
  bagian: ['Tata Usaha', 'Keuangan', 'Perpustakaan', 'Sarpras'][i % 4] ?? null,
  status_kepegawaian: i % 3 === 0 ? 'GTY' : 'HONORER',
  no_hp: `0813${String(40000000 + i * 57)}`,
  role: 'STAF_TU',
  is_active: true,
  created_at: WAKTU,
  updated_at: WAKTU,
}));

const ORTU: OrangTua[] = Array.from({ length: 31 }, (_, i) => ({
  id: uuid('22000000', i + 1),
  id_user: i % 4 !== 0 ? uuid('27000000', i + 1) : null,
  nama_lengkap: `${NAMA[(i + 5) % NAMA.length]} ${i + 1}`,
  hubungan: ['AYAH', 'IBU', 'WALI'][i % 3] ?? 'WALI',
  pekerjaan: i % 2 === 0 ? 'Wiraswasta' : 'Karyawan Swasta',
  pendidikan_terakhir: null,
  no_hp: `0856${String(50000000 + i * 43)}`,
  email: null,
  alamat: 'Jl. Contoh No. 1',
  penghasilan_bulanan: 3000000 + i * 100000,
  created_at: WAKTU,
  updated_at: WAKTU,
}));

const cocokNama = (b: { nama_lengkap: string }) => b.nama_lengkap;

// Field DTO (`guru.dto.ts`, `staf.dto.ts`, `siswa.dto.ts`). Mock menolak field lain 400 seperti `forbidNonWhitelisted` (BUG-005, BUG-008).
const PROFIL = ['nip', 'jabatan', 'status_kepegawaian', 'no_hp'];
const GURU_BUAT = [...PROFIL, 'username', 'email', 'password', 'nama_lengkap', 'nuptk', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin', 'agama', 'pendidikan_terakhir'];
const GURU_UBAH = [...PROFIL, 'nama_lengkap', 'email', 'nuptk', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin', 'agama', 'pendidikan_terakhir', 'is_active'];
const STAF_BUAT = [...PROFIL, 'username', 'email', 'password', 'nama_lengkap', 'role', 'bagian'];
const STAF_UBAH = [...PROFIL, 'nama_lengkap', 'email', 'role', 'bagian', 'is_active'];
const ORTU_BUAT = ['nama_lengkap', 'hubungan', 'pekerjaan', 'pendidikan_terakhir', 'no_hp', 'email', 'alamat', 'penghasilan_bulanan'];

/** Aturan akun `CreateGuruDto`/`CreateStafDto`: sandi 8-72 karakter, username berpola, dan username atau email wajib salah satu. */
function galatAkun(b: Record<string, unknown>): Response | null {
  const sandi = str(b.password);
  if (sandi === null || sandi.length < 8 || sandi.length > 72) return galatField('password', 'password must be longer than or equal to 8 characters');
  if (b.username !== undefined && !POLA_USERNAME.test(String(b.username))) return galatField('username', 'username 3-50 karakter: huruf kecil, angka, titik, garis bawah, atau strip');
  if (!str(b.username) && !str(b.email)) return galat(400, 'Isi username atau email');
  return null;
}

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
    paramLain: ['is_active'],
    buat: (b) => {
      const asing = bodyAsing(b, GURU_BUAT);
      if (asing) return asing;
      if (!wajib(b, 'nama_lengkap')) return galatField('nama_lengkap', 'nama_lengkap tidak boleh kosong');
      if (str(b.nama_lengkap)?.toUpperCase() === 'TOLAK') return galatField('nama_lengkap', 'nama_lengkap tidak boleh memakai kata TOLAK');
      const akun = galatAkun(b);
      if (akun) return akun;
      const username = str(b.username) ?? String(b.email).split('@')[0] ?? 'guru';
      return {
        id: crypto.randomUUID(), id_user: crypto.randomUUID(), username, nip: str(b.nip), nuptk: str(b.nuptk), nama_lengkap: String(b.nama_lengkap),
        tempat_lahir: str(b.tempat_lahir), tanggal_lahir: str(b.tanggal_lahir), jenis_kelamin: b.jenis_kelamin === 'L' || b.jenis_kelamin === 'P' ? b.jenis_kelamin : null,
        agama: str(b.agama), pendidikan_terakhir: str(b.pendidikan_terakhir), jabatan: str(b.jabatan), status_kepegawaian: str(b.status_kepegawaian),
        no_hp: str(b.no_hp), email: str(b.email), fase: [], is_active: true, created_at: WAKTU, updated_at: WAKTU,
      };
    },
    ubah: (lama, b) => bodyAsing(b, GURU_UBAH) ?? ({ ...lama, ...b } as Guru),
    hapus: true,
  }),
  ...crud<Staf>({
    path: '/staf',
    data: STAF,
    cari: { param: 'q', teks: (s) => [cocokNama(s), s.nip ?? ''] },
    paramLain: ['is_active'],
    buat: (b) => {
      const asing = bodyAsing(b, STAF_BUAT);
      if (asing) return asing;
      if (!wajib(b, 'nama_lengkap')) return galatField('nama_lengkap', 'nama_lengkap tidak boleh kosong');
      const akun = galatAkun(b);
      if (akun) return akun;
      const role = b.role === 'KASIR' || b.role === 'BENDAHARA' ? b.role : 'STAF_TU';
      return {
        id: crypto.randomUUID(), id_user: crypto.randomUUID(), username: str(b.username) ?? String(b.email).split('@')[0] ?? 'staf', email: str(b.email),
        nip: str(b.nip), nama_lengkap: String(b.nama_lengkap), jabatan: str(b.jabatan), bagian: str(b.bagian), status_kepegawaian: str(b.status_kepegawaian),
        no_hp: str(b.no_hp), role, is_active: true, created_at: WAKTU, updated_at: WAKTU,
      };
    },
    ubah: (lama, b) => bodyAsing(b, STAF_UBAH) ?? ({ ...lama, ...b } as Staf),
    hapus: true,
  }),
  // Orang tua: GET, POST, dan PATCH (USL-025). Tidak ada DELETE (BUG-008). `nik` dan `id_user` ditolak 400 (NIK di F3-10).
  ...crud<OrangTua>({
    path: '/orang-tua',
    data: ORTU,
    cari: { param: 'q', teks: (o) => [o.nama_lengkap, o.no_hp ?? ''] },
    buat: (b) => {
      const asing = bodyAsing(b, ORTU_BUAT);
      if (asing) return asing;
      if (!wajib(b, 'nama_lengkap')) return galatField('nama_lengkap', 'nama_lengkap tidak boleh kosong');
      return {
        id: crypto.randomUUID(), id_user: null, nama_lengkap: String(b.nama_lengkap), hubungan: str(b.hubungan), pekerjaan: str(b.pekerjaan),
        pendidikan_terakhir: str(b.pendidikan_terakhir), no_hp: str(b.no_hp), email: str(b.email), alamat: str(b.alamat),
        penghasilan_bulanan: typeof b.penghasilan_bulanan === 'number' ? b.penghasilan_bulanan : null, created_at: WAKTU, updated_at: WAKTU,
      };
    },
    ubah: (lama, b) => bodyAsing(b, ORTU_BUAT) ?? ({ ...lama, ...b } as OrangTua),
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
  // Template akhiran/paralel nama rombel (ADM-12). Didaftarkan sebelum /kelas/:id supaya tidak tertangkap parameter :id.
  ...(() => {
    let daftarTemplate: TemplateKelas[] = [
      { id: uuid('49000000', 1), nama_template: 'A', urutan: 1, is_active: true, created_at: WAKTU, updated_at: WAKTU },
      { id: uuid('49000000', 2), nama_template: 'B', urutan: 2, is_active: true, created_at: WAKTU, updated_at: WAKTU },
      { id: uuid('49000000', 3), nama_template: 'C', urutan: 3, is_active: true, created_at: WAKTU, updated_at: WAKTU },
      { id: uuid('49000000', 4), nama_template: 'Unggulan', urutan: 4, is_active: true, created_at: WAKTU, updated_at: WAKTU },
    ];
    const rapikan = (items: TemplateKelas[]) => items.map((t, i) => ({ ...t, urutan: i + 1 }));
    return [
      http.get(`${API}/kelas/template`, ({ request }) => {
        if (!penggunaDari(request)) return galat(401, 'Unauthorized');
        const aktif = new URL(request.url).searchParams.get('is_active');
        const hasil = aktif === 'true' ? daftarTemplate.filter((t) => t.is_active) : aktif === 'false' ? daftarTemplate.filter((t) => !t.is_active) : daftarTemplate;
        return ok([...hasil].sort((a, b) => a.urutan - b.urutan || a.nama_template.localeCompare(b.nama_template)));
      }),
      http.post(`${API}/kelas/template`, async ({ request }) => {
        if (!penggunaDari(request)) return galat(401, 'Unauthorized');
        const b = (await request.json()) as Record<string, unknown>;
        const nama = String(b.nama_template ?? '').trim();
        if (!nama) return galatField('nama_template', 'nama_template tidak boleh kosong');
        if (daftarTemplate.some((t) => t.nama_template.toLowerCase() === nama.toLowerCase())) return galat(409, 'Template rombel dengan nama tersebut sudah ada');
        const baru: TemplateKelas = { id: crypto.randomUUID(), nama_template: nama, urutan: daftarTemplate.length + 1, is_active: true, created_at: WAKTU, updated_at: WAKTU };
        const susunan = [...daftarTemplate];
        if (b.posisi === 'ATAS') {
          susunan.unshift(baru);
        } else if (b.posisi === 'TUKAR' && typeof b.tukar_dengan_id === 'string') {
          const idx = susunan.findIndex((t) => t.id === b.tukar_dengan_id);
          if (idx < 0) return galat(422, 'Template tujuan tukar tidak ditemukan');
          susunan.push(baru);
          [susunan[idx], susunan[susunan.length - 1]] = [susunan[susunan.length - 1]!, susunan[idx]!];
        } else {
          susunan.push(baru);
        }
        daftarTemplate = rapikan(susunan);
        return ok(daftarTemplate.find((t) => t.id === baru.id)!, 'Template rombel dibuat', 201);
      }),
      http.patch(`${API}/kelas/template/:id`, async ({ request, params }) => {
        if (!penggunaDari(request)) return galat(401, 'Unauthorized');
        const lama = daftarTemplate.find((t) => t.id === params.id);
        if (!lama) return galat(404, 'Template rombel tidak ditemukan');
        const b = (await request.json()) as Record<string, unknown>;
        const nama = typeof b.nama_template === 'string' ? b.nama_template.trim() : lama.nama_template;
        if (daftarTemplate.some((t) => t.id !== lama.id && t.nama_template.toLowerCase() === nama.toLowerCase())) {
          return galat(409, 'Template rombel dengan nama tersebut sudah ada');
        }
        const terbarui: TemplateKelas = {
          ...lama,
          nama_template: nama,
          is_active: typeof b.is_active === 'boolean' ? b.is_active : lama.is_active,
        };
        const susunan = daftarTemplate.map((t) => (t.id === terbarui.id ? terbarui : t));
        const curIdx = susunan.findIndex((t) => t.id === terbarui.id);
        if (b.posisi === 'ATAS') {
          const [it] = susunan.splice(curIdx, 1);
          susunan.unshift(it!);
        } else if (b.posisi === 'BAWAH') {
          const [it] = susunan.splice(curIdx, 1);
          susunan.push(it!);
        } else if (b.posisi === 'TUKAR' && typeof b.tukar_dengan_id === 'string') {
          const tIdx = susunan.findIndex((t) => t.id === b.tukar_dengan_id);
          if (tIdx < 0) return galat(422, 'Template tujuan tukar tidak ditemukan');
          [susunan[curIdx], susunan[tIdx]] = [susunan[tIdx]!, susunan[curIdx]!];
        }
        daftarTemplate = rapikan(susunan);
        return ok(daftarTemplate.find((t) => t.id === terbarui.id)!, 'Template rombel diperbarui');
      }),
      http.delete(`${API}/kelas/template/:id`, ({ request, params }) => {
        if (!penggunaDari(request)) return galat(401, 'Unauthorized');
        if (!daftarTemplate.some((t) => t.id === params.id)) return galat(404, 'Template rombel tidak ditemukan');
        daftarTemplate = rapikan(daftarTemplate.filter((t) => t.id !== params.id));
        return ok(null, 'Template rombel dihapus');
      }),
    ];
  })(),
  // PR #123: kelas. `tingkat` dan `program_keahlian` tidak bisa diubah lewat PATCH.
  ...crud<Kelas>({
    path: '/kelas',
    data: KELAS_MOCK,
    cari: { param: 'q', teks: (k) => [k.nama_kelas] },
    filter: { param: 'tingkat', cocok: (k, v) => k.tingkat === v },
    buat: (b, semua) => {
      if (semua.some((k) => k.nama_kelas.toLowerCase() === String(b.nama_kelas ?? '').toLowerCase())) return galat(409, 'Data sudah ada');
      return {
        id: crypto.randomUUID(), id_ruangan: str(b.id_ruangan), nama_kelas: String(b.nama_kelas), tingkat: String(b.tingkat), fase: faseUntukTingkat(String(b.tingkat)),
        program_keahlian: str(b.program_keahlian), kapasitas: typeof b.kapasitas === 'number' ? b.kapasitas : null, is_active: true,
      };
    },
    ubah: (lama, b) => ({
      ...lama,
      nama_kelas: typeof b.nama_kelas === 'string' ? b.nama_kelas : lama.nama_kelas,
      fase: faseUntukTingkat(lama.tingkat),
      kapasitas: typeof b.kapasitas === 'number' ? b.kapasitas : lama.kapasitas,
      id_ruangan: typeof b.id_ruangan === 'string' ? b.id_ruangan : lama.id_ruangan,
      is_active: typeof b.is_active === 'boolean' ? b.is_active : lama.is_active,
    }),
    hapus: true,
  }),
];
