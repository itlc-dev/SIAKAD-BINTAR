import { cilBuilding, cilCalendar, cilEducation, cilLockLocked, cilPeople, cilSchool, cilUser } from '@coreui/icons';
import type { Jenjang, Role } from '@siakad/shared-types';

/**
 * Satu sumber untuk route dan menu (PLAN frontend §5.3). Menu sidebar dan route guard dibangun dari daftar ini, jadi tidak
 * mungkin berbeda. `roles` disalin dari kolom "Role Akses" `API_AND_DB_LOGIC.md` §1.2 untuk endpoint utama halaman itu.
 * UI hanya menyembunyikan: penolakan sebenarnya tetap di backend.
 */
export type Portal = 'publik' | 'siswa-ortu' | 'admin' | 'kasir' | 'yayasan';

export interface RouteDef {
  kode: string;
  path: string;
  portal: Portal;
  /** Kosong pada halaman publik. Pada halaman lain, kosong = ditolak (fail-closed, sama dengan RolesGuard). */
  roles?: Role[];
  /** Meniru `@JenjangScope('SMK')`: menu disembunyikan di jenjang lain, URL langsung menampilkan 403. */
  hanyaJenjang?: Jenjang[];
  menu?: { grup: string; label: string; ikon: string | string[] };
}

export const ROUTES: RouteDef[] = [
  { kode: 'PUB-01', path: '/login', portal: 'publik' },
  {
    kode: 'ADM-05',
    path: '/admin/siswa',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK'],
    menu: { grup: 'Data Master', label: 'Siswa', ikon: cilPeople },
  },
  // ADM-06: tiga route, satu halaman. Lihat: semua role ADM-05. Tambah dan ubah: AJ dan TU.
  { kode: 'ADM-06B', path: '/admin/siswa/baru', portal: 'admin', roles: ['ADMIN_JENJANG', 'STAF_TU'] },
  {
    kode: 'ADM-06',
    path: '/admin/siswa/:id',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK'],
  },
  { kode: 'ADM-06U', path: '/admin/siswa/:id/ubah', portal: 'admin', roles: ['ADMIN_JENJANG', 'STAF_TU'] },
  {
    kode: 'ADM-04',
    path: '/admin/users',
    portal: 'admin',
    roles: ['ADMIN_JENJANG'],
    menu: { grup: 'Pengguna', label: 'Manajemen User', ikon: cilLockLocked },
  },
  {
    kode: 'ADM-08',
    path: '/admin/guru',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'STAF_TU'],
    menu: { grup: 'Data Master', label: 'Guru & Staf', ikon: cilEducation },
  },
  // Tab Staf pada halaman yang sama (ADM-08): tanpa menu sendiri.
  { kode: 'ADM-08S', path: '/admin/staf', portal: 'admin', roles: ['ADMIN_JENJANG', 'STAF_TU'] },
  {
    kode: 'ADM-09',
    path: '/admin/orang-tua',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'STAF_TU'],
    menu: { grup: 'Data Master', label: 'Orang Tua/Wali', ikon: cilUser },
  },
  {
    kode: 'ADM-10',
    path: '/admin/tahun-ajaran',
    portal: 'admin',
    roles: ['ADMIN_JENJANG'],
    menu: { grup: 'Akademik', label: 'Tahun Ajaran', ikon: cilCalendar },
  },
  {
    kode: 'ADM-11',
    path: '/admin/kelas',
    portal: 'admin',
    roles: ['ADMIN_JENJANG'],
    menu: { grup: 'Akademik', label: 'Kelas', ikon: cilSchool },
  },
  {
    kode: 'ADM-12',
    path: '/admin/rombel',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'GURU', 'WALI_KELAS'],
    menu: { grup: 'Akademik', label: 'Rombel', ikon: cilPeople },
  },
  { kode: 'ADM-13', path: '/admin/rombel/:id', portal: 'admin', roles: ['ADMIN_JENJANG', 'GURU', 'WALI_KELAS'] },
  {
    kode: 'ADM-33',
    path: '/admin/inventaris/master',
    portal: 'admin',
    roles: ['STAF_TU', 'ADMIN_JENJANG'],
    menu: { grup: 'Sarana', label: 'Ruangan & Kategori', ikon: cilBuilding },
  },
];
