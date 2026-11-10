import { JENJANG_LIST, ROLE_LIST } from '@siakad/shared-types';
import { http } from 'msw';
import type { UserBaris } from '../features/master/tipe';
import { galat, ok, penggunaDari } from './auth';
import { crud, galatField, str, wajib } from './master';

/** Mock /users (ADM-04). SEMENTARA: kontrak password awal, `GET /roles`, dan `GET /unit-jenjang` belum ada (GAP-02). */
const API = import.meta.env.VITE_API_BASE_URL;
const NAMA = ['Rina Marlina', 'Teguh Wibowo', 'Sari Indah', 'Hendra Gunawan', 'Yuni Astuti', 'Dedi Kurniawan', 'Wulan Dari', 'Rudi Hartono'];

const users: UserBaris[] = Array.from({ length: 22 }, (_, i) => ({
  id: `60000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  nama_lengkap: `${NAMA[i % NAMA.length]} ${i + 1}`,
  username: `user${i + 1}`,
  email: i % 2 === 0 ? `user${i + 1}@example.test` : null,
  no_hp: `0811${String(20000000 + i * 31)}`,
  is_active: i % 7 !== 6,
  last_login_at: i % 3 === 0 ? null : '2026-11-05T08:30:00Z',
  roles: i === 0
    ? [{ role: 'SUPER_ADMIN', jenjang: null }]
    : [{ role: i % 4 === 0 ? 'ADMIN_JENJANG' : 'GURU', jenjang: 'SD' }],
}));

const daftar = crud<UserBaris>({
  path: '/users',
  data: users,
  cari: { param: 'q', teks: (u) => [u.nama_lengkap, u.username, u.email ?? ''] },
  // `jenjang` diterima backend (ListUsersQueryDto) tetapi belum disaring oleh mock.
  paramLain: ['jenjang'],
  filter: { param: 'role', cocok: (u, v) => u.roles.some((r) => r.role === v) },
  buat: (b, semua) => {
    if (!wajib(b, 'nama_lengkap')) return galatField('nama_lengkap', 'nama_lengkap tidak boleh kosong');
    const nomor = semua.length + 1;
    return { id: crypto.randomUUID(), nama_lengkap: String(b.nama_lengkap), username: `user${nomor}`, email: str(b.email), no_hp: str(b.no_hp), is_active: true, last_login_at: null, roles: [] };
  },
  ubah: (lama, b) => ({ ...lama, nama_lengkap: str(b.nama_lengkap) ?? lama.nama_lengkap, email: str(b.email) ?? lama.email, no_hp: str(b.no_hp) ?? lama.no_hp }),
  hapus: true,
});

export const userHandlers = [
  ...daftar,
  // Hanya SUPER_ADMIN yang boleh mengubah role (kontrak). Peran valid dicek terhadap ROLE_LIST dan JENJANG_LIST.
  http.put(`${API}/users/:id/roles`, async ({ request }) => {
    const pengguna = penggunaDari(request);
    if (!pengguna) return galat(401, 'Unauthorized');
    if (!pengguna.roles.some((r) => r.role === 'SUPER_ADMIN')) return galat(403, 'Role Anda tidak diizinkan');
    const { roles } = (await request.json()) as { roles: { role: string; jenjang: string | null }[] };
    const salah = roles.findIndex((r) => !(ROLE_LIST as readonly string[]).includes(r.role) || (r.jenjang !== null && !(JENJANG_LIST as readonly string[]).includes(r.jenjang)));
    if (salah >= 0) return galat(400, 'Validasi gagal', [{ field: `roles.${salah}.role`, message: 'role atau jenjang tidak valid' }]);
    return ok({ jumlah_role: roles.length });
  }),
  http.post(`${API}/users/bulk-generate`, async ({ request }) => {
    if (!penggunaDari(request)) return galat(401, 'Unauthorized');
    const { sumber } = (await request.json()) as { sumber: string };
    if (!['SISWA', 'GURU', 'ORTU'].includes(sumber)) return galat(400, 'Validasi gagal', [{ field: 'sumber', message: 'sumber harus SISWA, GURU, atau ORTU' }]);
    return ok({ dibuat: 40, dilewati: 12, gagal: [{ alasan: 'Username bertabrakan', jumlah: 2 }] });
  }),
];
