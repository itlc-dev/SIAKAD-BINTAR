import { PESAN_NO_HP, POLA_NO_HP, type AlasanResetSandi, type ApiFieldError, type CreateUserRequest, type Role, type RoleAssignment, type ResetSandiRequest, type RoleRef, type UnitJenjangRingkas, type UpdateUserRequest, type UserRoleInput } from '@siakad/shared-types';
import type { NilaiForm } from '../../components/ui/FormBuilder';
import { teks, teksNullable, teksOpsional, type BolehKosong } from '../master/util';

// Pembentuk payload halaman user (ADM-04). Modul murni agar mudah diuji (BUG-006).
// `CreateUserDto` mewajibkan `username` dan `password`; `PUT /users/:id/roles` memakai `{ id_role, id_unit_jenjang }` (UUID dari
// `GET /roles` dan `GET /unit-jenjang`), bukan nama role dan kode jenjang.

/** `POLA_USERNAME` backend (`user/username.ts`). */
export const POLA_USERNAME = /^[a-z0-9][a-z0-9._-]{2,49}$/;
export const SANDI_MIN = 8;
export const SANDI_MAX = 72;

/** Body `POST /users` (`CreateUserDto`), opsional menyertakan role awal secara atomik. Sandi tidak di-trim. */
export const bodyBuatUser = (n: NilaiForm, barisRole?: BarisRole[]): CreateUserRequest => {
  const rolesValid = barisRole?.filter((b) => b.id_role !== '');
  return {
    username: teks(n.username),
    nama_lengkap: teks(n.nama_lengkap),
    email: teksOpsional(n.email),
    no_hp: teksOpsional(n.no_hp),
    password: typeof n.password === 'string' ? n.password : '',
    ...(rolesValid && rolesValid.length > 0 ? bodyRoles(rolesValid) : {}),
  };
};

/** Body `PATCH /users/:id` (`UpdateUserDto`): tanpa `username` dan `password`. Email dan No HP yang dikosongkan dikirim `null` (BUG-036). */
export const bodyUbahUser = (n: NilaiForm): BolehKosong<UpdateUserRequest, 'email' | 'no_hp'> => ({
  nama_lengkap: teks(n.nama_lengkap),
  email: teksNullable(n.email),
  no_hp: teksNullable(n.no_hp),
});

/** Validasi klien yang meniru `CreateUserDto` (hanya saat tambah). Server tetap penentu. */
export function periksaUser(n: NilaiForm, mode: 'tambah' | 'ubah'): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  const email = teks(n.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) galat.push({ field: 'email', message: 'Format email tidak valid' });
  const hp = teks(n.no_hp);
  if (hp && !POLA_NO_HP.test(hp)) galat.push({ field: 'no_hp', message: PESAN_NO_HP }); // BUG-038
  if (mode === 'ubah') return galat;
  if (!POLA_USERNAME.test(teks(n.username))) galat.push({ field: 'username', message: 'Username 3-50 karakter: huruf kecil, angka, titik, garis bawah, atau strip' });
  const sandi = typeof n.password === 'string' ? n.password : '';
  if (sandi.length < SANDI_MIN || sandi.length > SANDI_MAX) galat.push({ field: 'password', message: `Kata sandi ${SANDI_MIN}-${SANDI_MAX} karakter` });
  return galat;
}

/** Satu baris di dialog "Kelola role". `id_unit_jenjang` kosong = "Semua jenjang" (role global, Delta D1). */
export interface BarisRole { id_role: string; id_unit_jenjang: string }

/**
 * Isi awal dialog dari role user saat ini. Role atau jenjang yang tidak ditemukan di daftar referensi dicatat di
 * `hilang` dan `tersembunyi` (untuk Admin Jenjang, role di luar kewenangan ditampilkan sebagai lencana baca-saja dan
 * dipertahankan oleh server; untuk Super Admin, memberi peringatan bila ada referensi tak dikenal).
 */
export function barisAwal(
  roles: RoleAssignment[],
  daftarRole: RoleRef[],
  daftarUnit: UnitJenjangRingkas[],
): { baris: BarisRole[]; hilang: number; tersembunyi: RoleAssignment[] } {
  const baris: BarisRole[] = [];
  const tersembunyi: RoleAssignment[] = [];
  for (const r of roles) {
    const idRole = daftarRole.find((x) => x.nama_role === r.role)?.id;
    const unit = r.jenjang === null ? '' : daftarUnit.find((x) => x.kode_jenjang === r.jenjang)?.id;
    if (!idRole || unit === undefined) tersembunyi.push(r);
    else baris.push({ id_role: idRole, id_unit_jenjang: unit });
  }
  return { baris, hilang: tersembunyi.length, tersembunyi };
}

/** Body `PUT /users/:id/roles` (`SetUserRolesDto`): `id_unit_jenjang` null untuk role global. */
export const bodyRoles = (baris: BarisRole[]): { roles: UserRoleInput[] } => ({
  roles: baris.map((b) => ({ id_role: b.id_role, id_unit_jenjang: b.id_unit_jenjang === '' ? null : b.id_unit_jenjang })),
});

/** Role yang memang dirancang global lintas unit (`id_unit_jenjang = null`) sehingga tidak memicu peringatan. */
export const ROLE_GLOBAL_WAJAR: readonly Role[] = ['SUPER_ADMIN', 'YAYASAN', 'PUSTAKAWAN'];

/** Role selain SUPER_ADMIN/YAYASAN/PUSTAKAWAN yang dipasang global berlaku di seluruh unit jenjang sekaligus (Delta D1): perlu peringatan. */
export function adaGlobalBukanSuperAdmin(baris: BarisRole[], daftarRole: RoleRef[]): boolean {
  return baris.some((b) => {
    if (b.id_unit_jenjang !== '' || b.id_role === '') return false;
    const nama = daftarRole.find((r) => r.id === b.id_role)?.nama_role;
    return nama !== undefined && !ROLE_GLOBAL_WAJAR.includes(nama);
  });
}

/** Label alasan reset sandi (ADM-04, T2-09). */
export const LABEL_ALASAN_RESET: Record<AlasanResetSandi, string> = {
  LUPA_SANDI: 'Lupa sandi',
  AKUN_TERKUNCI: 'Akun terkunci',
  DIDUGA_BOCOR: 'Sandi diduga bocor',
  LAINNYA: 'Lainnya',
};

/** Body `POST /users/:id/reset-sandi`. `LAINNYA` wajib catatan (server menolak 422 bila kosong). */
export function bodyReset(alasan: AlasanResetSandi, catatan: string): ResetSandiRequest {
  const c = catatan.trim();
  return c ? { alasan, catatan: c } : { alasan };
}

export function periksaReset(alasan: AlasanResetSandi | '', catatan: string): string | null {
  if (!alasan) return 'Pilih alasan reset';
  if (alasan === 'LAINNYA' && !catatan.trim()) return 'Catatan wajib diisi untuk alasan Lainnya';
  if (catatan.trim().length > 500) return 'Catatan maksimal 500 karakter';
  return null;
}

