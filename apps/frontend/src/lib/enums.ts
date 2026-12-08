import type { Role } from '@siakad/shared-types';

/** Nama role untuk tampilan (PLAN frontend §5.1). Jangan menulis string role langsung di halaman. */
export const NAMA_ROLE: Record<Role, string> = {
  DEVELOPER: 'Developer Sistem',
  SUPER_ADMIN: 'Super Admin',
  YAYASAN: 'Pengurus Yayasan',
  ADMIN_JENJANG: 'Admin Jenjang',
  KEPALA_SEKOLAH: 'Kepala Sekolah',
  WAKIL_KEPALA_SEKOLAH: 'Wakil Kepala Sekolah',
  GURU: 'Guru Mata Pelajaran',
  WALI_KELAS: 'Wali Kelas',
  GURU_BK: 'Guru BK',
  STAF_TU: 'Staf TU',
  PUSTAKAWAN: 'Pustakawan Yayasan',
  KASIR: 'Petugas Kasir',
  BENDAHARA: 'Bendahara',
  SISWA: 'Siswa',
  ORANG_TUA: 'Orang Tua/Wali',
  SEKRETARIS_KELAS: 'Sekretaris Kelas',
};

/** Nama unit untuk judul dan sidebar. `YAYASAN` dipakai pada host admin. */
export const NAMA_UNIT: Record<string, string> = {
  SD: 'SD',
  SMP: 'SMP',
  MTS: 'MTs',
  SMA: 'SMA',
  SMKTR: 'SMK TR',
  SMKBM: 'SMK BM',
  DEMO: 'Demo',
  YAYASAN: 'Yayasan',
};
