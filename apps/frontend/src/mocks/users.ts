import { JENJANG_LIST, ROLE_LIST, type RoleRef, type UnitJenjangRingkas } from '@siakad/shared-types';
import { http } from 'msw';
import type { UserBaris } from '../features/master/tipe';
import { galat, ok, penggunaDari } from './auth';
import { bodyAsing, crud, galatField, str, wajib } from './master';

/**
 * Mock /users, /roles, /unit-jenjang (ADM-04). Mengikuti `user.dto.ts` (BUG-006): POST butuh `username` dan `password`, PUT roles memakai
 * `{ id_role, id_unit_jenjang }`. `POST /users/bulk-generate` sengaja tidak dimock: endpoint-nya Tahap 2 (USL-012), belum ada (BUG-010).
 */
const API = import.meta.env.VITE_API_BASE_URL;
const NAMA = ['Rina Marlina', 'Teguh Wibowo', 'Sari Indah', 'Hendra Gunawan', 'Yuni Astuti', 'Dedi Kurniawan', 'Wulan Dari', 'Rudi Hartono'];

const uuid = (awalan: string, i: number) => `${awalan}-0000-4000-8000-${String(i).padStart(12, '0')}`;
const ROLE_MOCK: RoleRef[] = ROLE_LIST.map((r, i) => ({ id: uuid('70000000', i + 1), nama_role: r, deskripsi: null, level_hierarki: (ROLE_LIST.length - i) * 10 }));
const UNIT_MOCK: UnitJenjangRingkas[] = JENJANG_LIST.map((j, i) => ({ id: uuid('71000000', i + 1), kode_jenjang: j, nama_jenjang: j, is_active: true }));
const POLA_USERNAME = /^[a-z0-9][a-z0-9._-]{2,49}$/;
const BUAT = ['username', 'nama_lengkap', 'email', 'no_hp', 'password', 'roles'];
const UBAH = ['nama_lengkap', 'email', 'no_hp', 'is_active'];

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
    const asing = bodyAsing(b, BUAT);
    if (asing) return asing;
    if (!wajib(b, 'nama_lengkap')) return galatField('nama_lengkap', 'nama_lengkap tidak boleh kosong');
    const username = str(b.username) ?? '';
    if (!POLA_USERNAME.test(username)) return galatField('username', 'username 3-50 karakter: huruf kecil, angka, titik, garis bawah, atau strip');
    const sandi = str(b.password) ?? '';
    if (sandi.length < 8 || sandi.length > 72) return galatField('password', 'password must be longer than or equal to 8 characters');
    if (semua.some((u) => u.username === username)) return galat(409, 'Data sudah ada');
    const rolesInput = Array.isArray(b.roles) ? (b.roles as { id_role: string; id_unit_jenjang: string | null }[]) : [];
    const roles = rolesInput
      .map((r) => {
        const ref = ROLE_MOCK.find((x) => x.id === r.id_role);
        const unit = r.id_unit_jenjang ? UNIT_MOCK.find((x) => x.id === r.id_unit_jenjang) : null;
        return ref ? { role: ref.nama_role, jenjang: unit?.kode_jenjang ?? null } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    return { id: crypto.randomUUID(), nama_lengkap: String(b.nama_lengkap), username, email: str(b.email), no_hp: str(b.no_hp), is_active: true, last_login_at: null, roles };
  },
  // PATCH: `is_active` mengaktifkan atau menonaktifkan akun (bisa dibalik), berbeda dari DELETE (BUG-009).
  ubah: (lama, b) =>
    bodyAsing(b, UBAH) ?? {
      ...lama,
      nama_lengkap: str(b.nama_lengkap) ?? lama.nama_lengkap,
      email: str(b.email) ?? lama.email,
      no_hp: str(b.no_hp) ?? lama.no_hp,
      is_active: typeof b.is_active === 'boolean' ? b.is_active : lama.is_active,
    },
  hapus: true,
});

export const userHandlers = [
  ...daftar,
  // Referensi untuk "Kelola role" & "Tambah user" (SA & AJ).
  http.get(`${API}/roles`, ({ request }) => {
    const pengguna = penggunaDari(request);
    if (!pengguna) return galat(401, 'Unauthorized');
    if (!pengguna.roles.some((r) => r.role === 'SUPER_ADMIN' || r.role === 'ADMIN_JENJANG')) return galat(403, 'Role Anda tidak diizinkan');
    return ok(ROLE_MOCK);
  }),
  http.get(`${API}/unit-jenjang`, ({ request }) => {
    const pengguna = penggunaDari(request);
    if (!pengguna) return galat(401, 'Unauthorized');
    if (!pengguna.roles.some((r) => r.role === 'SUPER_ADMIN' || r.role === 'ADMIN_JENJANG')) return galat(403, 'Role Anda tidak diizinkan');
    return ok(UNIT_MOCK);
  }),
  // SA penuh & AJ untuk role operasional di jenjangnya. Body `{ roles: [{ id_role, id_unit_jenjang }] }`, keduanya UUID dari referensi.
  http.put(`${API}/users/:id/roles`, async ({ request }) => {
    const pengguna = penggunaDari(request);
    if (!pengguna) return galat(401, 'Unauthorized');
    if (!pengguna.roles.some((r) => r.role === 'SUPER_ADMIN' || r.role === 'ADMIN_JENJANG')) return galat(403, 'Role Anda tidak diizinkan');
    const { roles } = (await request.json()) as { roles?: Record<string, unknown>[] };
    if (!Array.isArray(roles)) return galat(400, 'Validasi gagal', [{ field: 'roles', message: 'roles must be an array' }]);
    for (const [i, r] of roles.entries()) {
      const asing = Object.keys(r).filter((k) => k !== 'id_role' && k !== 'id_unit_jenjang');
      if (asing.length) return galat(400, 'Validasi gagal', asing.map((f) => ({ field: `roles.${i}.${f}`, message: `property ${f} should not exist` })));
      if (!ROLE_MOCK.some((x) => x.id === r.id_role)) return galat(400, 'Validasi gagal', [{ field: `roles.${i}.id_role`, message: 'id_role must be a UUID' }]);
      if (r.id_unit_jenjang !== null && !UNIT_MOCK.some((x) => x.id === r.id_unit_jenjang)) {
        return galat(400, 'Validasi gagal', [{ field: `roles.${i}.id_unit_jenjang`, message: 'id_unit_jenjang must be a UUID' }]);
      }
    }
    return ok({ jumlah_role: roles.length });
  }),
];
