import {
  cilBook,
  cilBuilding,
  cilCloudUpload,
  cilGlobeAlt,
  cilImage,
  cilNewspaper,
  cilPeople,
  cilSettings,
  cilSpeedometer,
  cilStar,
} from '@coreui/icons';
import type { CmsRole } from '@bintar-cms/types';

export interface RouteDef {
  kode: string;
  path: string;
  judul: string;
  roles: readonly CmsRole[];
  menu?: {
    grup: 'UTAMA' | 'KONTEN' | 'PROFIL & PROGRAM' | 'PUBLIKASI' | 'SISTEM';
    label: string;
    ikon: string | string[];
  };
}

export const ROUTES: RouteDef[] = [
  {
    kode: 'CMS-01',
    path: '/',
    judul: 'Dasbor CMS',
    roles: ['SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG'],
    menu: { grup: 'UTAMA', label: 'Dasbor', ikon: cilSpeedometer },
  },
  {
    kode: 'CMS-02',
    path: '/konten/pos',
    judul: 'Berita, Pengumuman & Artikel',
    roles: ['SUPER_ADMIN', 'EDITOR'],
    menu: { grup: 'KONTEN', label: 'Pos & Berita', ikon: cilNewspaper },
  },
  {
    kode: 'CMS-03',
    path: '/konten/prestasi',
    judul: 'Prestasi Siswa',
    roles: ['SUPER_ADMIN', 'EDITOR'],
    menu: { grup: 'KONTEN', label: 'Prestasi', ikon: cilStar },
  },
  {
    kode: 'CMS-04',
    path: '/konten/fasilitas',
    judul: 'Fasilitas Sekolah',
    roles: ['SUPER_ADMIN', 'EDITOR'],
    menu: { grup: 'KONTEN', label: 'Fasilitas', ikon: cilBuilding },
  },
  {
    kode: 'CMS-05',
    path: '/konten/media',
    judul: 'Pustaka Media & Brosur',
    roles: ['SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG'],
    menu: { grup: 'KONTEN', label: 'Pustaka Media', ikon: cilImage },
  },
  {
    kode: 'CMS-06',
    path: '/profil/program',
    judul: 'Program Jenjang',
    roles: ['SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG'],
    menu: { grup: 'PROFIL & PROGRAM', label: 'Program Jenjang', ikon: cilBook },
  },
  {
    kode: 'CMS-07',
    path: '/profil/pengaturan',
    judul: 'Pengaturan Sekolah & Tautan',
    roles: ['SUPER_ADMIN'],
    menu: { grup: 'PROFIL & PROGRAM', label: 'Pengaturan Sekolah', ikon: cilSettings },
  },
  {
    kode: 'CMS-08',
    path: '/publikasi',
    judul: 'Publikasi Situs Statis',
    roles: ['SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG'],
    menu: { grup: 'PUBLIKASI', label: 'Publikasikan Situs', ikon: cilGlobeAlt },
  },
  {
    kode: 'CMS-09',
    path: '/sistem/pengguna',
    judul: 'Pengguna CMS',
    roles: ['SUPER_ADMIN'],
    menu: { grup: 'SISTEM', label: 'Pengguna CMS', ikon: cilPeople },
  },
  {
    kode: 'CMS-10',
    path: '/akun',
    judul: 'Akun & Ganti Sandi',
    roles: ['SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG'],
  },
];

export const IKON_UNGGAH = cilCloudUpload;
