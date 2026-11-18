export const JENJANG_LIST = ['SD', 'SMP', 'MTS', 'SMA', 'SMK'] as const;
export type Jenjang = (typeof JENJANG_LIST)[number];

/** SEKRETARIS_KELAS (KEP-25): akun khusus pengisi absensi harian satu rombel, ditautkan lewat `rombel.id_user_sekretaris`. */
export const ROLE_LIST = ['SUPER_ADMIN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS',
  'GURU_BK', 'STAF_TU', 'KASIR', 'BENDAHARA', 'SISWA', 'ORANG_TUA', 'SEKRETARIS_KELAS'] as const;
export type Role = (typeof ROLE_LIST)[number];
