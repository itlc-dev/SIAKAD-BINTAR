import { cilPeople } from '@coreui/icons';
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
  menu?: { grup: string; label: string; ikon: readonly string[] | string };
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
];
