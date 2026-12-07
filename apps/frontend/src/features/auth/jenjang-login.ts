import type { Jenjang } from '@siakad/shared-types';
import type { HostInfo } from '../../app/host';

export type TargetLoginJenjang = Jenjang | 'admin';

export interface InfoJenjangLogin {
  id: TargetLoginJenjang | 'sso' | 'siakad' | 'perpustakaan';
  abbr: string;
  nama: string;
  subjudul: string;
  pillText: string;
}

export interface AplikasiSso {
  id: 'siakad' | 'perpustakaan';
  abbr: string;
  nama: string;
  deskripsi: string;
}

/** Daftar aplikasi internal yayasan yang tampil di Launcher SSO (`sso.<domain>/aplikasi`). Mudah diperluas (Perpustakaan, dll.). */
export const DAFTAR_APLIKASI_SSO: readonly AplikasiSso[] = [
  {
    id: 'siakad',
    abbr: 'SIAKAD',
    nama: 'SIAKAD Bina Taruna',
    deskripsi: 'Sistem Informasi Akademik, Rapor, & Keuangan Sekolah',
  },
  {
    id: 'perpustakaan',
    abbr: 'PUSTAKA',
    nama: 'Perpustakaan Bina Taruna',
    deskripsi: 'Katalog buku, peminjaman, dan sirkulasi perpustakaan yayasan',
  },
] as const;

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

/**
 * Sekolah fiktif untuk demo (`demo.<domain>`). Sengaja TIDAK masuk `PILIHAN_JENJANG_LOGIN`: pemilih jenjang di halaman login hanya
 * memuat sekolah nyata, sedangkan host `demo.` tetap mendapat tampilan login sendiri lewat `infoTargetUnit` dan `infoJenjangAktif`.
 */
export const INFO_DEMO_LOGIN: InfoJenjangLogin = {
  id: 'DEMO',
  abbr: 'DEMO',
  nama: 'Sekolah Demo SIAKAD',
  subjudul: 'Masuk ke SIAKAD Demo',
  pillText: 'SIAKAD Demo',
};

const SEMUA_INFO_JENJANG: readonly InfoJenjangLogin[] = [...PILIHAN_JENJANG_LOGIN, INFO_DEMO_LOGIN];

export const INFO_YAYASAN_LOGIN: InfoJenjangLogin = {
  id: 'admin',
  abbr: 'Yayasan',
  nama: 'Portal Yayasan Bina Taruna',
  subjudul: 'Portal Yayasan',
  pillText: 'Portal Yayasan',
};

export const INFO_SSO_LOGIN: InfoJenjangLogin = {
  id: 'sso',
  abbr: 'SSO',
  nama: 'SSO Bina Taruna',
  subjudul: 'Satu Akun untuk Layanan Yayasan',
  pillText: 'SSO Bina Taruna',
};

export const INFO_SIAKAD_LOGIN: InfoJenjangLogin = {
  id: 'siakad',
  abbr: 'SIAKAD',
  nama: 'SIAKAD Bina Taruna',
  subjudul: 'Masuk ke SIAKAD Bina Taruna',
  pillText: 'SIAKAD Bina Taruna',
};

export const INFO_PERPUSTAKAAN_LOGIN: InfoJenjangLogin = {
  id: 'perpustakaan',
  abbr: 'Pustaka',
  nama: 'Perpustakaan Bina Taruna',
  subjudul: 'Masuk ke Perpustakaan Bina Taruna',
  pillText: 'Perpustakaan Bina Taruna',
};

/** Metadata tampilan untuk satu target unit (Portal Yayasan atau salah satu jenjang). */
export function infoTargetUnit(target: TargetLoginJenjang): InfoJenjangLogin {
  if (target === 'admin') return INFO_YAYASAN_LOGIN;
  return SEMUA_INFO_JENJANG.find((item) => item.id === target) ?? PILIHAN_JENJANG_LOGIN[0];
}

/** Mengembalikan metadata jenjang, Portal Yayasan, hub SIAKAD, atau gerbang SSO sesuai host aktif. */
export function infoJenjangAktif(infoHost: Pick<HostInfo, 'mode' | 'jenjang'>): InfoJenjangLogin {
  if (infoHost.mode === 'sso') return INFO_SSO_LOGIN;
  if (infoHost.mode === 'siakad') return INFO_SIAKAD_LOGIN;
  if (infoHost.mode === 'perpustakaan') return INFO_PERPUSTAKAAN_LOGIN;
  if (infoHost.mode === 'yayasan') return INFO_YAYASAN_LOGIN;
  const cocok = SEMUA_INFO_JENJANG.find((item) => item.id === infoHost.jenjang);
  return cocok ?? PILIHAN_JENJANG_LOGIN[0];
}
