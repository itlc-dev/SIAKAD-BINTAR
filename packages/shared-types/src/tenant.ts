/**
 * Unit jenjang = satu schema database = satu sekolah. SMK dipecah menjadi dua sekolah terpisah (kepala sekolah, kop, dan tanda
 * tangan masing-masing): SMKTR (Teknik/Rekayasa, SMK lama) dan SMKBM (Bisnis/Manajemen). Kode tanpa garis bawah karena dipakai
 * sebagai label subdomain (`smktr.<domain>`), nama schema (`schema_smktr`), dan nilai `X-Jenjang`.
 */
export const JENJANG_LIST = ['SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM'] as const;
export type Jenjang = (typeof JENJANG_LIST)[number];

/** Unit yang berjenis SMK: punya peminatan (`program_keahlian`), PKL, dan UKK. */
export const JENJANG_SMK = ['SMKTR', 'SMKBM'] as const;
export type JenjangSmk = (typeof JENJANG_SMK)[number];

export const adalahSmk = (jenjang: string | null | undefined): jenjang is JenjangSmk =>
  (JENJANG_SMK as readonly string[]).includes(jenjang ?? '');

/** SEKRETARIS_KELAS (KEP-25): akun khusus pengisi absensi harian satu rombel, ditautkan lewat `rombel.id_user_sekretaris`. */
export const ROLE_LIST = ['SUPER_ADMIN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS',
  'GURU_BK', 'STAF_TU', 'KASIR', 'BENDAHARA', 'SISWA', 'ORANG_TUA', 'SEKRETARIS_KELAS'] as const;
export type Role = (typeof ROLE_LIST)[number];
