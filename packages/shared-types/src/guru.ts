// Modul guru (Bayu): /guru, /staf, /pegawai (F2-04). Tabel `guru` dan `staf` per jenjang (`erd.md` §3.1).
// Akun login ada di schema_yayasan.users; satu orang = satu `id_user`, dibuat bersamaan dengan baris guru atau staf.
import type { Jenjang, Role } from './tenant';
import type { JenisKelamin } from './siswa';

// JENIS_KELAMIN_LIST dan JenisKelamin didefinisikan sekali di siswa.ts (PR #124); dipakai ulang di sini supaya index.ts tidak mengekspor ganda.

/** Role yang boleh diberikan lewat POST /staf. GURU_BK dan KEPALA_SEKOLAH bukan staf. SEMENTARA: daftar belum dikonfirmasi sekolah. */
export const ROLE_STAF_LIST = ['STAF_TU', 'KASIR', 'BENDAHARA'] as const;
export type RoleStaf = (typeof ROLE_STAF_LIST)[number];

/** Baris guru. `username` dibaca dari schema_yayasan.users lewat `id_user`. */
export interface Guru {
  id: string;
  id_user: string;
  username: string | null;
  nip: string | null;
  nuptk: string | null;
  nama_lengkap: string;
  tempat_lahir: string | null;
  /** YYYY-MM-DD */
  tanggal_lahir: string | null;
  jenis_kelamin: JenisKelamin | null;
  agama: string | null;
  pendidikan_terakhir: string | null;
  jabatan: string | null;
  status_kepegawaian: string | null;
  no_hp: string | null;
  email: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

// GET /guru?q=&is_active=&page=&limit= (AJ, TU). `q` mencari nama, NIP, NUPTK.
export interface ListGuruQuery {
  q?: string;
  is_active?: boolean;
  page?: number;
  limit?: number;
}

/**
 * POST /guru (AJ, TU). Membuat akun login (role GURU di jenjang ini) dan baris guru dalam satu transaksi.
 * `username` boleh dikosongkan bila `email` ada: diambil dari prefix email (KEP-06: `budi`, `budi2`, `budi3`, ...).
 */
export interface CreateGuruRequest {
  username?: string;
  email?: string;
  password: string;
  nama_lengkap: string;
  nip?: string;
  nuptk?: string;
  tempat_lahir?: string;
  /** YYYY-MM-DD */
  tanggal_lahir?: string;
  jenis_kelamin?: JenisKelamin;
  agama?: string;
  pendidikan_terakhir?: string;
  jabatan?: string;
  status_kepegawaian?: string;
  no_hp?: string;
}

// PATCH /guru/:id (AJ, TU). Kata sandi dan username diubah lewat /users. DELETE /guru/:id = soft delete.
export type UpdateGuruRequest = Partial<Omit<CreateGuruRequest, 'username' | 'password'>> & { is_active?: boolean };

/** Baris staf. Staf tidak punya kolom email: email ada di akunnya. */
export interface Staf {
  id: string;
  id_user: string;
  username: string | null;
  email: string | null;
  nip: string | null;
  nama_lengkap: string;
  jabatan: string | null;
  bagian: string | null;
  status_kepegawaian: string | null;
  no_hp: string | null;
  /** Role akun saat ini di jenjang ini. */
  role: RoleStaf | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

// GET /staf?q=&is_active=&page=&limit= (AJ, TU)
export type ListStafQuery = ListGuruQuery;

// POST /staf (AJ, TU). Sama dengan POST /guru, role akun dari `role` (bawaan STAF_TU).
export interface CreateStafRequest {
  username?: string;
  email?: string;
  password: string;
  nama_lengkap: string;
  role?: RoleStaf;
  nip?: string;
  jabatan?: string;
  bagian?: string;
  status_kepegawaian?: string;
  no_hp?: string;
}

// PATCH /staf/:id. DELETE /staf/:id = soft delete.
export type UpdateStafRequest = Partial<Omit<CreateStafRequest, 'username' | 'password'>> & { is_active?: boolean };

/** GET /pegawai/lintas-jenjang (SUPER_ADMIN, route yayasan tanpa X-Jenjang): orang yang punya akses ke lebih dari satu jenjang. */
export interface PegawaiLintasJenjang {
  id_user: string;
  username: string;
  nama_lengkap: string;
  email: string | null;
  jenjang: Jenjang[];
  roles: { role: Role; jenjang: Jenjang | null }[];
}
