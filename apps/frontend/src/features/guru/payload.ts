import type { ApiFieldError, CreateGuruRequest, CreateStafRequest, Guru, RoleStaf, Staf, UpdateGuruRequest, UpdateStafRequest } from '@siakad/shared-types';
import type { NilaiForm } from '../../components/ui/FormBuilder';
import { aktif, keIsian, teks, teksOpsional } from '../master/util';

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

/** Validasi akun baru yang meniru `CreateGuruDto`/`CreateStafDto` (hanya mode tambah). Server tetap penentu. */
export function periksaAkunBaru(n: NilaiForm, mode: Mode): ApiFieldError[] {
  if (mode !== 'tambah') return [];
  const galat: ApiFieldError[] = [];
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

export function bodyGuru(n: NilaiForm, mode: 'tambah'): CreateGuruRequest;
export function bodyGuru(n: NilaiForm, mode: 'ubah'): UpdateGuruRequest;
export function bodyGuru(n: NilaiForm, mode: Mode): CreateGuruRequest | UpdateGuruRequest {
  const profil = {
    nama_lengkap: teks(n.nama_lengkap),
    email: teksOpsional(n.email),
    nip: teksOpsional(n.nip),
    nuptk: teksOpsional(n.nuptk),
    jabatan: teksOpsional(n.jabatan),
    status_kepegawaian: teksOpsional(n.status_kepegawaian),
    no_hp: teksOpsional(n.no_hp),
  };
  return mode === 'tambah' ? { ...profil, username: teksOpsional(n.username), password: sandi(n.password) } : { ...profil, is_active: aktif(n.is_active) };
}

export function bodyStaf(n: NilaiForm, mode: 'tambah'): CreateStafRequest;
export function bodyStaf(n: NilaiForm, mode: 'ubah'): UpdateStafRequest;
export function bodyStaf(n: NilaiForm, mode: Mode): CreateStafRequest | UpdateStafRequest {
  const role = teksOpsional(n.role) as RoleStaf | undefined;
  const profil = {
    nama_lengkap: teks(n.nama_lengkap),
    email: teksOpsional(n.email),
    role,
    nip: teksOpsional(n.nip),
    jabatan: teksOpsional(n.jabatan),
    bagian: teksOpsional(n.bagian),
    status_kepegawaian: teksOpsional(n.status_kepegawaian),
    no_hp: teksOpsional(n.no_hp),
  };
  return mode === 'tambah' ? { ...profil, username: teksOpsional(n.username), password: sandi(n.password) } : { ...profil, is_active: aktif(n.is_active) };
}

export const dariGuru = (g: Guru): NilaiForm => ({
  nama_lengkap: g.nama_lengkap, email: keIsian(g.email), nip: keIsian(g.nip), nuptk: keIsian(g.nuptk), jabatan: keIsian(g.jabatan),
  status_kepegawaian: keIsian(g.status_kepegawaian), no_hp: keIsian(g.no_hp), is_active: g.is_active,
});

export const dariStaf = (s: Staf): NilaiForm => ({
  nama_lengkap: s.nama_lengkap, email: keIsian(s.email), role: keIsian(s.role), nip: keIsian(s.nip), jabatan: keIsian(s.jabatan),
  bagian: keIsian(s.bagian), status_kepegawaian: keIsian(s.status_kepegawaian), no_hp: keIsian(s.no_hp), is_active: s.is_active,
});
