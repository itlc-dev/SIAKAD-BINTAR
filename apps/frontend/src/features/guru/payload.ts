import { PESAN_NO_HP, POLA_NO_HP, type ApiFieldError, type CreateGuruRequest, type CreateStafRequest, type Guru, type RoleStaf, type Staf, type UpdateGuruRequest, type UpdateStafRequest } from '@siakad/shared-types';
import type { NilaiForm } from '../../components/ui/FormBuilder';
import { aktif, keIsian, teks, teksNullable, teksOpsional, type BolehKosong } from '../master/util';

// Pembentuk payload form guru dan staf (ADM-08). Modul murni agar mudah diuji (BUG-005).
// Backend memakai `forbidNonWhitelisted`: field di luar DTO ditolak 400. Tambah dan ubah punya DTO berbeda:
// tambah wajib `password` dan (`username` atau `email`) dan tidak punya `is_active`; ubah tidak punya `username` dan `password`.

type Mode = 'tambah' | 'ubah';

/** `POLA_USERNAME` backend (`user/username.ts`). */
export const POLA_USERNAME = /^[a-z0-9][a-z0-9._-]{2,49}$/;
export const SANDI_MIN = 8;
export const SANDI_MAX = 72;

/** Sandi tidak di-trim: spasi di awal atau akhir sah dan ikut di-hash backend. */
const sandi = (v: unknown): string => (typeof v === 'string' ? v : '');

/** No HP pegawai: pola bersama siswa/orang tua (BUG-038), berlaku saat tambah dan ubah. */
function periksaNoHp(n: NilaiForm): ApiFieldError[] {
  const hp = teks(n.no_hp);
  return hp && !POLA_NO_HP.test(hp) ? [{ field: 'no_hp', message: PESAN_NO_HP }] : [];
}

/** Validasi yang meniru `CreateGuruDto`/`CreateStafDto` (akun baru hanya mode tambah; No HP di kedua mode). Server tetap penentu. */
export function periksaAkunBaru(n: NilaiForm, mode: Mode): ApiFieldError[] {
  if (mode !== 'tambah') return periksaNoHp(n);
  const galat: ApiFieldError[] = periksaNoHp(n);
  const username = teks(n.username);
  const email = teks(n.email);
  const kata = sandi(n.password);
  if (username && !POLA_USERNAME.test(username)) {
    galat.push({ field: 'username', message: 'Username 3-50 karakter: huruf kecil, angka, titik, garis bawah, atau strip' });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) galat.push({ field: 'email', message: 'Format email tidak valid' });
  if (!username && !email) galat.push({ field: 'username', message: 'Isi username atau email (username diambil dari awalan email)' });
  if (kata.length < SANDI_MIN || kata.length > SANDI_MAX) galat.push({ field: 'password', message: `Kata sandi ${SANDI_MIN}-${SANDI_MAX} karakter` });
  return galat;
}

/** Body PATCH guru: kolom opsional yang dikosongkan dikirim `null` supaya benar-benar terhapus (BUG-036). */
export type UbahGuru = BolehKosong<UpdateGuruRequest, 'email' | 'nip' | 'nuptk' | 'jabatan' | 'status_kepegawaian' | 'no_hp'>;

export function bodyGuru(n: NilaiForm, mode: 'tambah'): CreateGuruRequest;
export function bodyGuru(n: NilaiForm, mode: 'ubah'): UbahGuru;
export function bodyGuru(n: NilaiForm, mode: Mode): CreateGuruRequest | UbahGuru {
  if (mode === 'ubah') {
    return {
      nama_lengkap: teks(n.nama_lengkap),
      email: teksNullable(n.email),
      nip: teksNullable(n.nip),
      nuptk: teksNullable(n.nuptk),
      jabatan: teksNullable(n.jabatan),
      status_kepegawaian: teksNullable(n.status_kepegawaian),
      no_hp: teksNullable(n.no_hp),
      is_active: aktif(n.is_active),
    };
  }
  return {
    nama_lengkap: teks(n.nama_lengkap),
    email: teksOpsional(n.email),
    nip: teksOpsional(n.nip),
    nuptk: teksOpsional(n.nuptk),
    jabatan: teksOpsional(n.jabatan),
    status_kepegawaian: teksOpsional(n.status_kepegawaian),
    no_hp: teksOpsional(n.no_hp),
    username: teksOpsional(n.username),
    password: sandi(n.password),
  };
}

/** Body PATCH staf: kolom opsional yang dikosongkan dikirim `null` (BUG-036). `role` kosong = tidak berubah (role tidak dikosongkan). */
export type UbahStaf = BolehKosong<UpdateStafRequest, 'email' | 'nip' | 'jabatan' | 'bagian' | 'status_kepegawaian' | 'no_hp'>;

export function bodyStaf(n: NilaiForm, mode: 'tambah'): CreateStafRequest;
export function bodyStaf(n: NilaiForm, mode: 'ubah'): UbahStaf;
export function bodyStaf(n: NilaiForm, mode: Mode): CreateStafRequest | UbahStaf {
  const role = teksOpsional(n.role) as RoleStaf | undefined;
  if (mode === 'ubah') {
    return {
      nama_lengkap: teks(n.nama_lengkap),
      email: teksNullable(n.email),
      role,
      nip: teksNullable(n.nip),
      jabatan: teksNullable(n.jabatan),
      bagian: teksNullable(n.bagian),
      status_kepegawaian: teksNullable(n.status_kepegawaian),
      no_hp: teksNullable(n.no_hp),
      is_active: aktif(n.is_active),
    };
  }
  return {
    nama_lengkap: teks(n.nama_lengkap),
    email: teksOpsional(n.email),
    role,
    nip: teksOpsional(n.nip),
    jabatan: teksOpsional(n.jabatan),
    bagian: teksOpsional(n.bagian),
    status_kepegawaian: teksOpsional(n.status_kepegawaian),
    no_hp: teksOpsional(n.no_hp),
    username: teksOpsional(n.username),
    password: sandi(n.password),
  };
}

/** Teks fase guru (PRM-19): "C, D", atau petunjuk bila guru belum punya pengampu. Baca saja, tidak dikirim ke server. */
export const teksFaseGuru = (fase: readonly string[] | undefined): string => (fase && fase.length > 0 ? fase.join(', ') : 'Otomatis setelah ada pengampu');

export const dariGuru = (g: Guru): NilaiForm => ({
  fase: teksFaseGuru(g.fase),
  nama_lengkap: g.nama_lengkap, email: keIsian(g.email), nip: keIsian(g.nip), nuptk: keIsian(g.nuptk), jabatan: keIsian(g.jabatan),
  status_kepegawaian: keIsian(g.status_kepegawaian), no_hp: keIsian(g.no_hp), is_active: g.is_active,
});

export const dariStaf = (s: Staf): NilaiForm => ({
  nama_lengkap: s.nama_lengkap, email: keIsian(s.email), role: keIsian(s.role), nip: keIsian(s.nip), jabatan: keIsian(s.jabatan),
  bagian: keIsian(s.bagian), status_kepegawaian: keIsian(s.status_kepegawaian), no_hp: keIsian(s.no_hp), is_active: s.is_active,
});

/**
 * Daftar peran staf yang boleh diberikan/dikelola oleh pengguna (BUG-074 / K-05, sama dengan `bolehMemberiRole` di backend):
 * - SUPER_ADMIN: STAF_TU, KASIR, BENDAHARA
 * - BENDAHARA: KASIR
 * - ADMIN_JENJANG / STAF_TU: STAF_TU
 */
export function peranStafDiizinkan(akses: { superAdmin: boolean; bendahara: boolean; adminAtauTu: boolean }): RoleStaf[] {
  if (akses.superAdmin) return ['STAF_TU', 'KASIR', 'BENDAHARA'];
  const daftar: RoleStaf[] = [];
  if (akses.adminAtauTu) daftar.push('STAF_TU');
  if (akses.bendahara) daftar.push('KASIR');
  return daftar;
}

/**
 * Apakah pengguna boleh mengubah atau menghapus baris staf ini (BUG-102, BUG-074 / K-05). Sama dengan `pastikanBolehMengelola` di backend:
 * tombol Ubah/Hapus hanya muncul pada baris yang perannya masuk kewenangan pengguna (atau baris tanpa peran / nonaktif).
 */
export function bolehKelolaStaf(peranDiizinkan: readonly RoleStaf[], role: RoleStaf | null): boolean {
  return !role || peranDiizinkan.includes(role);
}
