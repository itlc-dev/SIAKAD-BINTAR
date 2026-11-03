export const JENJANG_LIST = ['SD', 'SMP', 'MTS', 'SMA', 'SMK'] as const;
export type Jenjang = (typeof JENJANG_LIST)[number];

export const ROLE_LIST = ['SUPER_ADMIN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS',
  'GURU_BK', 'STAF_TU', 'KASIR', 'BENDAHARA', 'SISWA', 'ORANG_TUA'] as const;
export type Role = (typeof ROLE_LIST)[number];

/** 1 = Senin ... 6 = Sabtu. Sama dengan slot_jam.hari. */
export const HARI_LIST = [1, 2, 3, 4, 5, 6] as const;
export type Hari = (typeof HARI_LIST)[number];
export const HARI_NAMA: Record<Hari, string> = { 1: 'Senin', 2: 'Selasa', 3: 'Rabu', 4: 'Kamis', 5: 'Jumat', 6: 'Sabtu' };

export const JENIS_SLOT_LIST = ['PELAJARAN', 'ISTIRAHAT'] as const;
export type JenisSlot = (typeof JENIS_SLOT_LIST)[number];

export const STATUS_PENEMPATAN_LIST = ['BELUM', 'DRAFT', 'DIUMUMKAN'] as const;
export type StatusPenempatan = (typeof STATUS_PENEMPATAN_LIST)[number];

export const STRATEGI_PENEMPATAN_LIST = ['CAMPUR', 'BERURUTAN'] as const;
export type StrategiPenempatan = (typeof STRATEGI_PENEMPATAN_LIST)[number];

export interface ApiMeta { page: number; limit: number; total: number; total_pages: number }
export interface ApiFieldError { field: string; message: string }
export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T | null;
  meta: ApiMeta | null;
  errors: ApiFieldError[] | null;
}
