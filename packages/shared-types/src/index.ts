export const JENJANG_LIST = ['SD', 'SMP', 'MTS', 'SMA', 'SMK'] as const;
export type Jenjang = (typeof JENJANG_LIST)[number];

export const ROLE_LIST = ['SUPER_ADMIN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS',
  'GURU_BK', 'STAF_TU', 'KASIR', 'BENDAHARA', 'SISWA', 'ORANG_TUA'] as const;
export type Role = (typeof ROLE_LIST)[number];

export interface ApiMeta { page: number; limit: number; total: number; total_pages: number }
export interface ApiFieldError { field: string; message: string }
export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T | null;
  meta: ApiMeta | null;
  errors: ApiFieldError[] | null;
}
