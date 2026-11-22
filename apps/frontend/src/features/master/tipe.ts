/**
 * SEMENTARA (F2-08): bentuk payload data master dipakai lokal sampai tipenya ada di `packages/shared-types`.
 * - Kelas, Rombel, TahunAjaran, Semester: sama dengan `shared-types/src/kelas.ts` di PR #123 (cabang feat/kelas-modul).
 * - Ruangan: sama dengan `shared-types/src/inventaris.ts` di PR #114 (cabang feat/ruangan-modul).
 * - Guru, Staf, OrangTua: tipe resmi dari `@siakad/shared-types` (diekspor ulang di bawah).
 * - Kategori, User: SEMENTARA, bentuknya mengikuti kolom di halaman spesifikasi ADM-xx.
 */

import type { RoleAssignment } from '@siakad/shared-types';

export interface TahunAjaran {
  id: string;
  kode: string;
  nama: string;
  tgl_mulai: string;
  tgl_selesai: string;
  is_active: boolean;
}

export interface Semester {
  id: string;
  id_tahun_ajaran: string;
  semester_ke: 1 | 2;
  nama: string;
  tgl_mulai: string;
  tgl_selesai: string;
  is_active: boolean;
}

export interface Kelas {
  id: string;
  id_ruangan: string | null;
  nama_kelas: string;
  tingkat: string;
  fase: string | null;
  program_keahlian: string | null;
  kapasitas: number | null;
  is_active: boolean;
}

export interface Rombel {
  id: string;
  id_kelas: string;
  id_semester: string;
  id_wali_kelas: string | null;
  /** Akun sekretaris kelas (KEP-25). */
  id_user_sekretaris: string | null;
  nama_rombel: string;
  jumlah_siswa: number;
  is_active: boolean;
  nama_kelas: string;
  tingkat: string;
}

export interface Ruangan {
  id: string;
  kode_ruangan: string;
  nama_ruangan: string;
  jenis_ruangan: string | null;
  kapasitas: number | null;
  lantai: string | null;
  kondisi: string | null;
  keterangan_kondisi?: string | null;
}

export interface Kategori {
  id: string;
  kode_kategori: string;
  nama_kategori: string;
}

/** Kontrak F2-03 dan F2-04 (`packages/shared-types`): `Guru`, `Staf`, `OrangTua` (BUG-005, BUG-008). */
export type { Guru, OrangTua, Staf } from '@siakad/shared-types';

export interface UserBaris {
  id: string;
  nama_lengkap: string;
  username: string;
  email: string | null;
  no_hp: string | null;
  is_active: boolean;
  last_login_at: string | null;
  roles: RoleAssignment[];
}

/** Pilihan status kepegawaian yayasan swasta (BUG-103: tanpa PNS/PPPK; penguncian enum di server menunggu K-10). */
export const STATUS_KEPEGAWAIAN = ['GTY', 'GTT', 'HONORER'] as const;
export const HUBUNGAN_ORTU = ['AYAH', 'IBU', 'WALI'] as const;
export const AGAMA = ['ISLAM', 'KRISTEN', 'KATOLIK', 'HINDU', 'BUDDHA', 'KONGHUCU'] as const;
export const JENIS_KELAMIN = [{ nilai: 'L', label: 'Laki-laki' }, { nilai: 'P', label: 'Perempuan' }] as const;

export const opsi = (daftar: readonly string[]) => daftar.map((n) => ({ nilai: n, label: n }));
