/**
 * SEMENTARA (F2-08): bentuk payload data master dipakai lokal sampai tipenya ada di `packages/shared-types`.
 * - Kelas, Rombel, TahunAjaran, Semester: sama dengan `shared-types/src/kelas.ts` di PR #123 (cabang feat/kelas-modul).
 * - Ruangan: sama dengan `shared-types/src/inventaris.ts` di PR #114 (cabang feat/ruangan-modul).
 * - Guru, Staf, OrangTua, Kategori, User: kontrak belum ada di backend (menunggu F2-03/F2-04, Bayu dan Yosua), bentuknya
 *   mengikuti kolom di halaman spesifikasi ADM-xx. Ganti dengan impor dari `@siakad/shared-types` begitu tersedia.
 */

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
}

export interface Kategori {
  id: string;
  kode_kategori: string;
  nama_kategori: string;
}

export interface Guru {
  id: string;
  nip: string | null;
  nuptk: string | null;
  nama_lengkap: string;
  jabatan: string | null;
  status_kepegawaian: string;
  no_hp: string | null;
  email: string | null;
  is_active: boolean;
  punya_akun: boolean;
}

export interface Staf {
  id: string;
  nip: string | null;
  nama_lengkap: string;
  jabatan: string | null;
  bagian: string | null;
  status_kepegawaian: string;
  no_hp: string | null;
  is_active: boolean;
}

/** `nik` dan `penghasilan_bulanan` hanya muncul di form/detail, tidak di kolom daftar (ADM-09). */
export interface OrangTua {
  id: string;
  nama_lengkap: string;
  hubungan: string;
  nik: string | null;
  pekerjaan: string | null;
  no_hp: string;
  email: string | null;
  alamat: string | null;
  penghasilan_bulanan: number | null;
  jumlah_anak: number;
  punya_akun: boolean;
}

export interface UserBaris {
  id: string;
  nama_lengkap: string;
  username: string;
  email: string | null;
  no_hp: string | null;
  is_active: boolean;
  last_login_at: string | null;
  roles: { role: string; jenjang: string | null }[];
}

/** Pilihan enum sementara (GAP-07 belum menetapkan nilainya). */
export const STATUS_KEPEGAWAIAN = ['PNS', 'PPPK', 'GTY', 'GTT', 'HONORER'] as const;
export const HUBUNGAN_ORTU = ['AYAH', 'IBU', 'WALI'] as const;
export const AGAMA = ['ISLAM', 'KRISTEN', 'KATOLIK', 'HINDU', 'BUDDHA', 'KONGHUCU'] as const;
export const JENIS_KELAMIN = [{ nilai: 'L', label: 'Laki-laki' }, { nilai: 'P', label: 'Perempuan' }] as const;

export const opsi = (daftar: readonly string[]) => daftar.map((n) => ({ nilai: n, label: n }));
