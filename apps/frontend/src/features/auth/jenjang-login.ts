import type { Jenjang } from '@siakad/shared-types';
import type { HostInfo } from '../../app/host';

export type TargetLoginJenjang = Jenjang | 'admin';

export interface InfoJenjangLogin {
  id: TargetLoginJenjang;
  abbr: string;
  nama: string;
  subjudul: string;
  pillText: string;
}

/**
 * Daftar 6 unit jenjang sekolah pada pemilih halaman login (PUB-01).
 * Urutan dan penamaan mengikuti desain login SIAKAD Bina Taruna.
 */
export const PILIHAN_JENJANG_LOGIN: readonly InfoJenjangLogin[] = [
  { id: 'SD', abbr: 'SD', nama: 'Sekolah Dasar', subjudul: 'Masuk ke SIAKAD SD', pillText: 'SIAKAD SD' },
  { id: 'SMP', abbr: 'SMP', nama: 'Sekolah Menengah Pertama', subjudul: 'Masuk ke SIAKAD SMP', pillText: 'SIAKAD SMP' },
  { id: 'MTS', abbr: 'MTs', nama: 'Madrasah Tsanawiyah', subjudul: 'Masuk ke SIAKAD MTs', pillText: 'SIAKAD MTs' },
  { id: 'SMA', abbr: 'SMA', nama: 'Sekolah Menengah Atas', subjudul: 'Masuk ke SIAKAD SMA', pillText: 'SIAKAD SMA' },
  { id: 'SMKBM', abbr: 'SMK-BM', nama: 'SMK Bisnis dan Manajemen', subjudul: 'Masuk ke SIAKAD SMK-BM', pillText: 'SIAKAD SMK-BM' },
  { id: 'SMKTR', abbr: 'SMK-TR', nama: 'SMK Teknologi dan Rekayasa', subjudul: 'Masuk ke SIAKAD SMK-TR', pillText: 'SIAKAD SMK-TR' },
] as const;

export const INFO_YAYASAN_LOGIN: InfoJenjangLogin = {
  id: 'admin',
  abbr: 'Yayasan',
  nama: 'Portal Yayasan Bina Taruna',
  subjudul: 'Portal Yayasan',
  pillText: 'Portal Yayasan',
};

/** Mengembalikan metadata jenjang atau Portal Yayasan sesuai host aktif. */
export function infoJenjangAktif(infoHost: Pick<HostInfo, 'mode' | 'jenjang'>): InfoJenjangLogin {
  if (infoHost.mode === 'yayasan') return INFO_YAYASAN_LOGIN;
  const cocok = PILIHAN_JENJANG_LOGIN.find((item) => item.id === infoHost.jenjang);
  return cocok ?? PILIHAN_JENJANG_LOGIN[0];
}
