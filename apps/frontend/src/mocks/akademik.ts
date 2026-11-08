import { http } from 'msw';
import type { Rombel, Semester, TahunAjaran } from '../features/master/tipe';
import { galat, ok, penggunaDari } from './auth';
import { halamanOk, KELAS_MOCK } from './master';
import { SISWA_DUMMY } from './siswa';

/**
 * Mock tahun ajaran, semester, rombel, dan penempatan (F2-08). Bentuk mengikuti PR #123 (feat/kelas-modul).
 * SEMENTARA (belum ada di backend): `GET /siswa?id_rombel=` dan `POST /rombel/:id/naik-kelas`.
 */
const API = import.meta.env.VITE_API_BASE_URL;
const uuid = (awalan: string, i: number) => `${awalan}-0000-4000-8000-${String(i).padStart(12, '0')}`;
const str = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v : null);

let tahunAjaran: TahunAjaran[] = [
  { id: uuid('50000000', 3), kode: '2027/2028', nama: 'Tahun Ajaran 2027/2028', tgl_mulai: '2027-07-12', tgl_selesai: '2028-06-24', is_active: false },
  { id: uuid('50000000', 2), kode: '2026/2027', nama: 'Tahun Ajaran 2026/2027', tgl_mulai: '2026-07-13', tgl_selesai: '2027-06-26', is_active: true },
  { id: uuid('50000000', 1), kode: '2025/2026', nama: 'Tahun Ajaran 2025/2026', tgl_mulai: '2025-07-14', tgl_selesai: '2026-06-27', is_active: false },
];

let semester: Semester[] = [
  { id: uuid('51000000', 1), id_tahun_ajaran: uuid('50000000', 1), semester_ke: 1, nama: 'Ganjil 2025/2026', tgl_mulai: '2025-07-14', tgl_selesai: '2025-12-20', is_active: false },
  { id: uuid('51000000', 2), id_tahun_ajaran: uuid('50000000', 1), semester_ke: 2, nama: 'Genap 2025/2026', tgl_mulai: '2026-01-05', tgl_selesai: '2026-06-27', is_active: false },
  { id: uuid('51000000', 3), id_tahun_ajaran: uuid('50000000', 2), semester_ke: 1, nama: 'Ganjil 2026/2027', tgl_mulai: '2026-07-13', tgl_selesai: '2026-12-19', is_active: true },
  { id: uuid('51000000', 4), id_tahun_ajaran: uuid('50000000', 2), semester_ke: 2, nama: 'Genap 2026/2027', tgl_mulai: '2027-01-04', tgl_selesai: '2027-06-26', is_active: false },
];

interface RombelDb { id: string; id_kelas: string; id_semester: string; id_wali_kelas: string | null; nama_rombel: string; is_active: boolean }
const SEM_AKTIF = uuid('51000000', 3);
const SEM_DEPAN = uuid('51000000', 4);
const GURU_ID = (i: number) => uuid('20000000', i);

let rombelDb: RombelDb[] = [
  ...KELAS_MOCK.filter((k) => k.is_active).map((k, i): RombelDb => ({
    id: uuid('52000000', i + 1), id_kelas: k.id, id_semester: SEM_AKTIF, id_wali_kelas: i % 4 === 3 ? null : GURU_ID(i + 1), nama_rombel: k.nama_kelas, is_active: true,
  })),
  // Rombel semester berikutnya: tujuan naik kelas.
  ...KELAS_MOCK.filter((k) => k.is_active).slice(0, 3).map((k, i): RombelDb => ({
    id: uuid('52000000', 100 + i), id_kelas: k.id, id_semester: SEM_DEPAN, id_wali_kelas: GURU_ID(i + 10), nama_rombel: `${k.nama_kelas} (Genap)`, is_active: true,
  })),
];

interface Penempatan { id_siswa: string; nomor_urut: number; status: 'AKTIF' | 'SELESAI' }
const anggota: Record<string, Penempatan[]> = {};
rombelDb.slice(0, 5).forEach((r, i) => {
  anggota[r.id] = SISWA_DUMMY.slice(i * 8, i * 8 + 8).map((s, n) => ({ id_siswa: s.id, nomor_urut: n + 1, status: 'AKTIF' }));
});

const aktifDi = (idRombel: string) => (anggota[idRombel] ?? []).filter((p) => p.status === 'AKTIF');

function keRombel(r: RombelDb): Rombel {
  const k = KELAS_MOCK.find((x) => x.id === r.id_kelas);
  return { ...r, jumlah_siswa: aktifDi(r.id).length, nama_kelas: k?.nama_kelas ?? '-', tingkat: k?.tingkat ?? '-' };
}

/** Anggota rombel untuk `GET /siswa?id_rombel=`. Dipakai handler siswa di handlers.ts. */
export function anggotaRombelDari(idRombel: string) {
  return (anggota[idRombel] ?? [])
    .map((p) => {
      const s = SISWA_DUMMY.find((x) => x.id === p.id_siswa);
      return s ? { id: s.id, nis: s.nis, nisn: s.nisn, nama_lengkap: s.nama_lengkap, jenis_kelamin: s.jenis_kelamin, nomor_urut: p.nomor_urut, status_penempatan: p.status } : null;
    })
    .filter((x) => x !== null)
    .sort((a, b) => a.nomor_urut - b.nomor_urut);
}

const tanggalSah = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export const akademikHandlers = [
  http.get(`${API}/tahun-ajaran`, ({ request }) => (penggunaDari(request) ? halamanOk(tahunAjaran, request) : galat(401, 'Unauthorized'))),
  http.post(`${API}/tahun-ajaran`, async ({ request }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const b = (await request.json()) as Record<string, unknown>;
    if (tahunAjaran.some((t) => t.kode === b.kode)) return galat(409, 'Data sudah ada');
    if (!tanggalSah(b.tgl_mulai)) return galat(400, 'Validasi gagal', [{ field: 'tgl_mulai', message: 'Format tanggal YYYY-MM-DD' }]);
    const baru: TahunAjaran = { id: crypto.randomUUID(), kode: String(b.kode), nama: String(b.nama), tgl_mulai: String(b.tgl_mulai), tgl_selesai: String(b.tgl_selesai), is_active: false };
    tahunAjaran = [baru, ...tahunAjaran];
    return ok(baru, 'OK', 201);
  }),
  http.patch(`${API}/tahun-ajaran/:id/aktifkan`, ({ request, params }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    if (!tahunAjaran.some((t) => t.id === params.id)) return galat(404, 'Data tidak ditemukan');
    tahunAjaran = tahunAjaran.map((t) => ({ ...t, is_active: t.id === params.id }));
    return ok(tahunAjaran.find((t) => t.id === params.id));
  }),

  http.get(`${API}/semester`, ({ request }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const idTa = new URL(request.url).searchParams.get('id_tahun_ajaran');
    return halamanOk(idTa ? semester.filter((s) => s.id_tahun_ajaran === idTa) : semester, request);
  }),
  http.post(`${API}/semester`, async ({ request }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const b = (await request.json()) as Record<string, unknown>;
    if (semester.some((s) => s.id_tahun_ajaran === b.id_tahun_ajaran && s.semester_ke === b.semester_ke)) return galat(409, 'Data sudah ada');
    const baru: Semester = { id: crypto.randomUUID(), id_tahun_ajaran: String(b.id_tahun_ajaran), semester_ke: b.semester_ke === 2 ? 2 : 1, nama: String(b.nama), tgl_mulai: String(b.tgl_mulai), tgl_selesai: String(b.tgl_selesai), is_active: false };
    semester = [...semester, baru];
    return ok(baru, 'OK', 201);
  }),
  http.patch(`${API}/semester/:id/aktifkan`, ({ request, params }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    if (!semester.some((s) => s.id === params.id)) return galat(404, 'Data tidak ditemukan');
    semester = semester.map((s) => ({ ...s, is_active: s.id === params.id }));
    return ok(semester.find((s) => s.id === params.id));
  }),

  http.get(`${API}/rombel`, ({ request }) => {
    const pengguna = penggunaDari(request);
    if (!pengguna) return galat(401, 'Unauthorized');
    const idSem = new URL(request.url).searchParams.get('id_semester');
    return halamanOk((idSem ? rombelDb.filter((r) => r.id_semester === idSem) : rombelDb).map(keRombel), request);
  }),
  http.post(`${API}/rombel`, async ({ request }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const b = (await request.json()) as Record<string, unknown>;
    if (rombelDb.some((r) => r.id_kelas === b.id_kelas && r.id_semester === b.id_semester)) return galat(409, 'Data sudah ada');
    const baru: RombelDb = { id: crypto.randomUUID(), id_kelas: String(b.id_kelas), id_semester: String(b.id_semester), id_wali_kelas: str(b.id_wali_kelas), nama_rombel: String(b.nama_rombel), is_active: true };
    rombelDb = [baru, ...rombelDb];
    return ok(keRombel(baru), 'OK', 201);
  }),
  http.patch(`${API}/rombel/:id`, async ({ request, params }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const lama = rombelDb.find((r) => r.id === params.id);
    if (!lama) return galat(404, 'Data tidak ditemukan');
    const b = (await request.json()) as Record<string, unknown>;
    const baru: RombelDb = {
      ...lama,
      nama_rombel: str(b.nama_rombel) ?? lama.nama_rombel,
      id_wali_kelas: 'id_wali_kelas' in b ? str(b.id_wali_kelas) : lama.id_wali_kelas,
      is_active: typeof b.is_active === 'boolean' ? b.is_active : lama.is_active,
    };
    rombelDb = rombelDb.map((r) => (r.id === baru.id ? baru : r));
    return ok(keRombel(baru));
  }),

  // PUT menggantikan seluruh daftar siswa AKTIF. Melebihi kapasitas → 422. Siswa yang sudah di rombel lain semester ini → 409.
  http.put(`${API}/rombel/:id/siswa`, async ({ request, params }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const r = rombelDb.find((x) => x.id === params.id);
    if (!r) return galat(404, 'Data tidak ditemukan');
    const { siswa } = (await request.json()) as { siswa: { id_siswa: string; nomor_urut?: number }[] };
    const kap = KELAS_MOCK.find((k) => k.id === r.id_kelas)?.kapasitas;
    if (kap && siswa.length > kap) return galat(422, `Jumlah siswa melebihi kapasitas kelas (${kap})`);
    const bentrok = rombelDb.some((o) => o.id !== r.id && o.id_semester === r.id_semester && siswa.some((s) => aktifDi(o.id).some((p) => p.id_siswa === s.id_siswa)));
    if (bentrok) return galat(409, 'Ada siswa yang sudah punya rombel lain di semester ini');
    const selesai = (anggota[r.id] ?? []).filter((p) => p.status === 'SELESAI');
    anggota[r.id] = [...selesai, ...siswa.map((s, i): Penempatan => ({ id_siswa: s.id_siswa, nomor_urut: s.nomor_urut ?? i + 1, status: 'AKTIF' }))];
    return ok({ id_rombel: r.id, jumlah_siswa: siswa.length });
  }),

  http.post(`${API}/rombel/:id/naik-kelas`, async ({ request, params }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const asal = rombelDb.find((x) => x.id === params.id);
    const { id_rombel_tujuan, id_siswa } = (await request.json()) as { id_rombel_tujuan: string; id_siswa: string[] };
    const tujuan = rombelDb.find((x) => x.id === id_rombel_tujuan);
    if (!asal || !tujuan) return galat(404, 'Data tidak ditemukan');
    if (tujuan.id_semester === asal.id_semester) return galat(422, 'Rombel tujuan harus berada di semester lain');
    anggota[asal.id] = (anggota[asal.id] ?? []).map((p) => (id_siswa.includes(p.id_siswa) && p.status === 'AKTIF' ? { ...p, status: 'SELESAI' } : p));
    const sudah = aktifDi(tujuan.id).length;
    anggota[tujuan.id] = [...(anggota[tujuan.id] ?? []), ...id_siswa.map((s, i): Penempatan => ({ id_siswa: s, nomor_urut: sudah + i + 1, status: 'AKTIF' }))];
    return ok({ dipindahkan: id_siswa.length });
  }),
];

