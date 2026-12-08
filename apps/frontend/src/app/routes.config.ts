import {
  cilBook, cilBuilding, cilBullhorn, cilCalendar, cilCalendarCheck, cilChartLine, cilChartPie, cilClock, cilCloudDownload, cilCommentSquare, cilContact, cilDevices,
  cilEducation, cilEnvelopeClosed, cilFingerprint, cilFolderOpen, cilHome, cilLibrary, cilList, cilLockLocked, cilMoney, cilNotes, cilPencil, cilPeople, cilSchool,
  cilPrint, cilSpeedometer, cilSpreadsheet, cilStar, cilTask, cilTransfer, cilUser, cilUserPlus, cilWallet,
} from '@coreui/icons';
import type { Jenjang, Role } from '@siakad/shared-types';
import { matchPath } from 'react-router-dom';

/**
 * Satu sumber untuk route dan menu (PLAN frontend §5.3). Menu sidebar dan route guard dibangun dari daftar ini, jadi tidak
 * mungkin berbeda. `roles` disalin dari kolom "Role Akses" `API_AND_DB_LOGIC.md` §1.2 untuk endpoint utama halaman itu.
 * UI hanya menyembunyikan: penolakan sebenarnya tetap di backend.
 */
export type Portal = 'publik' | 'siswa-ortu' | 'admin' | 'kasir' | 'yayasan' | 'perpustakaan';

export interface RouteDef {
  kode: string;
  path: string;
  portal: Portal;
  /** Kosong pada halaman publik. Pada halaman lain, kosong = ditolak (fail-closed, sama dengan RolesGuard). */
  roles?: Role[];
  /** Meniru `@JenjangScope('SMKTR', 'SMKBM')`: menu disembunyikan di jenjang lain, URL langsung menampilkan 403. */
  hanyaJenjang?: Jenjang[];
  menu?: { grup: string; label: string; ikon: string | string[] };
  /** Judul breadcrumb untuk route tanpa menu (BUG-019). Route bermenu memakai `menu.label`. */
  judul?: string;
  /** Kode route bermenu yang menaungi route ini: menu itu tetap tersorot dan menjadi bagian breadcrumb (BUG-019). */
  induk?: string;
  /**
   * F3-15 (SCOPE.md §3, sprint MVP §0.2): menu tampil, tetapi halamannya "Fitur ini sedang dalam pengembangan"
   * (`FiturDalamPengembanganPage`, didaftarkan otomatis di `halaman.ts`). Tidak ada tautan mati atau 404 saat demo.
   */
  dikunci?: { keterangan: string };
}

/**
 * Apakah `next` (path nyata, boleh memuat query dan hash) mengarah ke salah satu route di `daftar` (BUG-016).
 * Path dicocokkan dengan pola route (`/admin/siswa/:id`), bukan dibandingkan sama persis. Hanya path internal: alamat
 * absolut atau `//host` ditolak supaya `?next=` tidak menjadi open redirect.
 */
export function nextCocokRoute(next: string, daftar: RouteDef[]): boolean {
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return false;
  const pathname = next.split(/[?#]/)[0] ?? '';
  return daftar.some((r) => matchPath({ path: r.path, end: true }, pathname) !== null);
}

/** F3-15: route terkunci yang cocok dengan `pathname`, untuk halaman "Fitur Dalam Pengembangan". */
export function routeDikunci(pathname: string, daftar: RouteDef[] = ROUTES): RouteDef | undefined {
  return daftar.find((r) => r.dikunci && matchPath({ path: r.path, end: true }, pathname) !== null);
}

/** Kode route yang menu sidebar-nya disorot untuk halaman ini. */
export const kodeMenuAktif = (def: RouteDef): string => def.induk ?? def.kode;

/** Breadcrumb: Beranda / grup menu / (menu induk) / judul halaman. Tidak pernah menampilkan kode halaman. */
export function jejakRoute(def: RouteDef, semua: RouteDef[] = ROUTES): string[] {
  const induk = def.induk ? semua.find((r) => r.kode === def.induk) : undefined;
  const menu = def.menu ?? induk?.menu;
  const jejak = ['Beranda'];
  if (menu) jejak.push(menu.grup);
  if (induk?.menu) jejak.push(induk.menu.label);
  jejak.push(def.menu?.label ?? def.judul ?? menu?.label ?? 'Halaman');
  return jejak;
}

/** Semua peran bersekolah boleh memakai katalog di portal perpustakaan (DEVELOPER tidak). */
const SEMUA_PERAN_PUSTAKA: Role[] = [
  'YAYASAN', 'PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS',
  'GURU_BK', 'KASIR', 'BENDAHARA', 'SISWA', 'ORANG_TUA', 'SEKRETARIS_KELAS',
];
/** Pinjaman Saya di portal perpustakaan: tanpa PUSTAKAWAN (petugas memakai menu Ringkasan/Koleksi/Sirkulasi). */
const PERAN_PINJAMAN_SAYA: Role[] = SEMUA_PERAN_PUSTAKA.filter((r) => r !== 'PUSTAKAWAN');

export const ROUTES: RouteDef[] = [
  { kode: 'PUB-01', path: '/login', portal: 'publik' },
  { kode: 'PUB-05', path: '/verifikasi/:token', portal: 'publik' }, // tanpa login (F5-07, BUG-041)
  // SO-01: halaman awal portal siswa-ortu (urutan ROUTES menentukan `halamanAwalPortal`, jadi harus paling depan di portal itu).
  {
    kode: 'SO-01',
    path: '/beranda',
    portal: 'siswa-ortu',
    roles: ['SISWA', 'ORANG_TUA'],
    menu: { grup: 'Utama', label: 'Beranda', ikon: cilHome },
  },
  // ADM-01: halaman awal portal admin bagi AJ dan KS (urutan ROUTES menentukan `halamanAwalPortal`, jadi harus paling depan di portal itu).
  {
    kode: 'ADM-01',
    path: '/admin',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'KEPALA_SEKOLAH'],
    menu: { grup: 'Beranda', label: 'Dashboard', ikon: cilSpeedometer },
  },
  {
    kode: 'ADM-05',
    path: '/admin/siswa',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK'],
    menu: { grup: 'Data Master', label: 'Siswa', ikon: cilPeople },
  },
  // ADM-06: tiga route, satu halaman. Lihat: semua role ADM-05. Tambah dan ubah: AJ dan TU.
  { kode: 'ADM-06B', path: '/admin/siswa/baru', portal: 'admin', roles: ['ADMIN_JENJANG', 'STAF_TU'], judul: 'Tambah Siswa', induk: 'ADM-05' },
  {
    kode: 'ADM-06',
    path: '/admin/siswa/:id',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK'],
    judul: 'Detail Siswa',
    induk: 'ADM-05',
  },
  { kode: 'ADM-06U', path: '/admin/siswa/:id/ubah', portal: 'admin', roles: ['ADMIN_JENJANG', 'STAF_TU'], judul: 'Ubah Siswa', induk: 'ADM-05' },
  // Gelombang 2 · N6 Mutasi Siswa (F3-16, R6). Catat/ubah/hapus: AJ dan TU; baca: + KS, WKS, BK, wali kelas.
  {
    kode: 'ADM-49',
    path: '/admin/mutasi-siswa',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU_BK', 'WALI_KELAS'],
    menu: { grup: 'Data Master', label: 'Mutasi Siswa', ikon: cilTransfer },
  },
  {
    kode: 'ADM-04',
    path: '/admin/users',
    portal: 'admin',
    roles: ['ADMIN_JENJANG'],
    menu: { grup: 'Pengguna', label: 'Manajemen User', ikon: cilLockLocked },
  },
  // ── PRM-01 (K-02) & PRM-09 (K-03): Audit Log lintas jenjang (DEVELOPER & SUPER_ADMIN) dan Bulk Generate Akun (khusus DEVELOPER). ──
  {
    kode: 'ADM-56',
    path: '/admin/audit-log',
    portal: 'admin',
    roles: ['DEVELOPER', 'SUPER_ADMIN'],
    menu: { grup: 'Pengguna', label: 'Audit Log', ikon: cilNotes },
  },
  {
    kode: 'ADM-57',
    path: '/admin/users/bulk-generate',
    portal: 'admin',
    roles: ['DEVELOPER'],
    menu: { grup: 'Pengguna', label: 'Bulk Generate Akun', ikon: cilUserPlus },
  },
  {
    kode: 'ADM-08',
    path: '/admin/guru',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'STAF_TU'],
    menu: { grup: 'Data Master', label: 'Guru & Staf', ikon: cilEducation },
  },
  // Tab Staf pada halaman yang sama (ADM-08): tanpa menu sendiri.
  { kode: 'ADM-08S', path: '/admin/staf', portal: 'admin', roles: ['ADMIN_JENJANG', 'STAF_TU'], judul: 'Staf', induk: 'ADM-08' },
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
    menu: { grup: 'Struktur Akademik', label: 'Tahun Ajaran', ikon: cilCalendar },
  },
  {
    kode: 'ADM-11',
    path: '/admin/kelas',
    portal: 'admin',
    roles: ['ADMIN_JENJANG'],
    menu: { grup: 'Struktur Akademik', label: 'Kelas', ikon: cilSchool },
  },
  {
    kode: 'ADM-12',
    path: '/admin/rombel',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'GURU', 'WALI_KELAS', 'STAF_TU'],
    menu: { grup: 'Struktur Akademik', label: 'Rombel', ikon: cilPeople },
  },
  { kode: 'ADM-13', path: '/admin/rombel/:id', portal: 'admin', roles: ['ADMIN_JENJANG', 'GURU', 'WALI_KELAS', 'STAF_TU'], judul: 'Anggota Rombel', induk: 'ADM-12' },
  {
    kode: 'ADM-14',
    path: '/admin/mapel',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'GURU'],
    menu: { grup: 'Struktur Akademik', label: 'Mata Pelajaran', ikon: cilBook },
  },
  // LM dan TP per mapel (BUG-105). Guru mapel hanya untuk mapel yang diampunya (server menjawab 403 untuk selainnya).
  { kode: 'ADM-16', path: '/admin/mapel/:id/tp', portal: 'admin', roles: ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'GURU'], judul: 'Lingkup Materi & TP', induk: 'ADM-14' },
  {
    kode: 'ADM-15',
    path: '/admin/pengampu',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS'],
    menu: { grup: 'Struktur Akademik', label: 'Pengampu Mapel', ikon: cilTask },
  },
  {
    kode: 'ADM-52',
    path: '/admin/periode-input',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'],
    menu: { grup: 'Penilaian', label: 'Periode Input Nilai', ikon: cilClock },
  },
  // ── Penyiapan tahun ajaran baru (BUG-106) ──
  {
    kode: 'ADM-45',
    path: '/admin/kurikulum',
    portal: 'admin',
    // GET /tahun-ajaran hanya untuk Admin Jenjang, jadi pemilih tahun ajaran halaman ini juga hanya untuk Admin Jenjang.
    roles: ['ADMIN_JENJANG'],
    menu: { grup: 'Struktur Akademik', label: 'Kurikulum Berlaku', ikon: cilList },
  },
  {
    kode: 'ADM-50',
    path: '/admin/predikat',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'KEPALA_SEKOLAH'],
    menu: { grup: 'Struktur Akademik', label: 'Rentang Predikat', ikon: cilStar },
  },
  {
    kode: 'ADM-17',
    path: '/admin/bobot-nilai',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'KEPALA_SEKOLAH'],
    menu: { grup: 'Penilaian', label: 'Bobot Nilai & KKM', ikon: cilChartLine },
  },
  {
    kode: 'ADM-33',
    path: '/admin/inventaris/master',
    portal: 'admin',
    roles: ['STAF_TU', 'ADMIN_JENJANG'],
    menu: { grup: 'Sarana', label: 'Ruangan & Kategori', ikon: cilBuilding },
  },
  // ── Gelombang 1 · N2 Inventaris Aset & Pemeliharaan (ADM-34). Kelola: TU & AJ; Baca aset: + KS. ──
  {
    kode: 'ADM-34',
    path: '/admin/inventaris',
    portal: 'admin',
    roles: ['STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH'],
    menu: { grup: 'Sarana', label: 'Aset', ikon: cilDevices },
  },
  {
    kode: 'ADM-34D',
    path: '/admin/inventaris/:id',
    portal: 'admin',
    roles: ['STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH'],
    judul: 'Detail Aset',
    induk: 'ADM-34',
  },

  // ── Putaran 2 (F4-08 jadwal, F3-03 absensi) ──
  {
    kode: 'ADM-40',
    path: '/admin/jadwal/jam',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'],
    menu: { grup: 'Jadwal & Absensi', label: 'Jam Pelajaran', ikon: cilClock },
  },
  {
    kode: 'ADM-41',
    path: '/admin/jadwal',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'KEPALA_SEKOLAH'],
    menu: { grup: 'Jadwal & Absensi', label: 'Jadwal Pelajaran', ikon: cilCalendar },
  },
  {
    kode: 'ADM-44',
    path: '/admin/jadwal/saya',
    portal: 'admin',
    roles: ['GURU', 'WALI_KELAS'],
    menu: { grup: 'Jadwal & Absensi', label: 'Jadwal Saya', ikon: cilCalendarCheck },
  },
  // KEP-25 absensi dua buku. Buku harian kelas: wali kelas atau akun sekretaris kelas rombel itu; AJ melihat dan boleh mengoreksi.
  {
    kode: 'ADM-25',
    path: '/admin/absensi',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'WALI_KELAS', 'SEKRETARIS_KELAS'],
    menu: { grup: 'Jadwal & Absensi', label: 'Absensi Harian', ikon: cilNotes },
  },
  // Buku mapel: guru pengampu mengisi presensi per jam pelajaran sesuai jadwal; independen dari absensi harian.
  {
    kode: 'ADM-54',
    path: '/admin/absensi/mapel',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'GURU', 'WALI_KELAS'],
    menu: { grup: 'Jadwal & Absensi', label: 'Presensi Mapel', ikon: cilList },
  },
  {
    kode: 'ADM-26',
    path: '/admin/absensi/rekap',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WALI_KELAS', 'GURU_BK'],
    menu: { grup: 'Jadwal & Absensi', label: 'Rekap Absensi', ikon: cilChartPie },
  },
  // SO-10: jadwal pelajaran siswa / anak orang tua (ROLE-02).
  {
    kode: 'SO-10',
    path: '/jadwal',
    portal: 'siswa-ortu',
    roles: ['SISWA', 'ORANG_TUA'],
    menu: { grup: 'Akademik', label: 'Jadwal', ikon: cilCalendar },
  },
  // SO-05: rekap & riwayat presensi bulanan siswa / anak orang tua (BUG-092, R13, ROLE-02).
  {
    kode: 'SO-05',
    path: '/presensi',
    portal: 'siswa-ortu',
    roles: ['SISWA', 'ORANG_TUA'],
    menu: { grup: 'Akademik', label: 'Presensi', ikon: cilCalendarCheck },
  },

  // ── Putaran 3 (F5-02 nilai). Tulis: guru pengampu sendiri (dan AJ); baca juga wali kelas, KS, WK. Hitung rapor: GM, WLK, AJ. ──
  {
    kode: 'ADM-19',
    path: '/admin/penilaian/sumatif',
    portal: 'admin',
    roles: ['GURU', 'WALI_KELAS', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH'],
    menu: { grup: 'Penilaian', label: 'Nilai Sumatif & Rapor', ikon: cilSpreadsheet },
  },
  {
    kode: 'ADM-18',
    path: '/admin/penilaian/formatif',
    portal: 'admin',
    roles: ['GURU', 'WALI_KELAS', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH'],
    menu: { grup: 'Penilaian', label: 'Nilai Formatif', ikon: cilPencil },
  },

  // ── Putaran 4 (F5-05, F5-06 rapor). ADM-20: wali kelas mengelola, AJ/KS/WK melihat. ADM-22: hanya kepala sekolah. SO-02: orang tua menyusul (GAP-22). ──
  {
    kode: 'ADM-20',
    path: '/admin/rapor',
    portal: 'admin',
    roles: ['WALI_KELAS', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH'],
    menu: { grup: 'Rapor', label: 'Rapor Kelas', ikon: cilNotes },
  },
  {
    kode: 'ADM-22',
    path: '/admin/rapor/persetujuan',
    portal: 'admin',
    roles: ['KEPALA_SEKOLAH'],
    menu: { grup: 'Rapor', label: 'Persetujuan Rapor', ikon: cilTask },
  },
  // ── Gelombang 1 · N4 Ekspor Rapor ZIP per jenjang (F5-17 / USL-020 / R4). ──
  {
    kode: 'ADM-53',
    path: '/admin/rapor/ekspor',
    portal: 'admin',
    roles: ['ADMIN_JENJANG'],
    menu: { grup: 'Rapor', label: 'Ekspor Rapor ZIP', ikon: cilCloudDownload },
  },
  {
    kode: 'SO-02',
    path: '/transkrip-nilai',
    portal: 'siswa-ortu',
    roles: ['SISWA', 'ORANG_TUA'],
    menu: { grup: 'Akademik', label: 'Transkrip Nilai', ikon: cilSpreadsheet },
  },

  // ── Putaran 5 (F4-05, F4-07, F4-10 bagian MVP): kasir SPP, tagihan, kartu ujian. SO-03/SO-04: orang tua menyusul (GAP-22). ──
  {
    kode: 'KSR-01',
    path: '/kasir',
    portal: 'kasir',
    roles: ['KASIR'],
    menu: { grup: 'Kasir', label: 'Dashboard & Shift', ikon: cilSpeedometer },
  },
  {
    kode: 'KSR-02',
    path: '/kasir/pembayaran',
    portal: 'kasir',
    roles: ['KASIR'],
    menu: { grup: 'Kasir', label: 'Pembayaran', ikon: cilWallet },
  },
  {
    kode: 'KSR-06',
    path: '/kasir/tagihan',
    portal: 'kasir',
    roles: ['KASIR', 'BENDAHARA'],
    menu: { grup: 'Kasir', label: 'Daftar Tagihan', ikon: cilMoney },
  },
  {
    kode: 'KSR-06A',
    path: '/admin/keuangan/tagihan',
    portal: 'admin',
    roles: ['BENDAHARA', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'STAF_TU'],
    menu: { grup: 'Keuangan', label: 'Daftar Tagihan', ikon: cilMoney },
  },
  // ── Gelombang 1 · N3 Laporan Keuangan Unit (KSR-07 & KSR-07A, R5, UX-WF-B2): tersedia di Portal Kasir & Admin. ──
  {
    kode: 'KSR-07',
    path: '/kasir/laporan',
    portal: 'kasir',
    roles: ['BENDAHARA'],
    menu: { grup: 'Kasir', label: 'Laporan Keuangan', ikon: cilChartLine },
  },
  {
    kode: 'KSR-07A',
    path: '/admin/keuangan/laporan',
    portal: 'admin',
    roles: ['BENDAHARA', 'KEPALA_SEKOLAH', 'ADMIN_JENJANG'],
    menu: { grup: 'Keuangan', label: 'Laporan Keuangan', ikon: cilChartLine },
  },
  // ── KSR-03 dispensasi kartu ujian (kasir) dan KSR-09 riwayatnya (bendahara di portal kasir; AJ, KS, bendahara di portal admin). ──
  {
    kode: 'KSR-03',
    path: '/kasir/dispensasi',
    portal: 'kasir',
    roles: ['KASIR'],
    menu: { grup: 'Kasir', label: 'Dispensasi Kartu', ikon: cilTask },
  },
  {
    kode: 'KSR-09',
    path: '/kasir/riwayat-dispensasi',
    portal: 'kasir',
    roles: ['BENDAHARA'],
    menu: { grup: 'Kasir', label: 'Riwayat Dispensasi', ikon: cilList },
  },
  {
    kode: 'KSR-09A',
    path: '/admin/keuangan/riwayat-dispensasi',
    portal: 'admin',
    roles: ['BENDAHARA', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH'],
    menu: { grup: 'Keuangan', label: 'Riwayat Dispensasi', ikon: cilList },
  },
  // ── F4-02: jenis tagihan (KSR-04) dan generate tagihan massal (KSR-05), di portal kasir (bendahara) dan admin. ──
  {
    kode: 'KSR-04',
    path: '/kasir/jenis-tagihan',
    portal: 'kasir',
    roles: ['BENDAHARA'],
    menu: { grup: 'Kasir', label: 'Jenis Tagihan', ikon: cilList },
  },
  {
    kode: 'KSR-04A',
    path: '/admin/keuangan/jenis-tagihan',
    portal: 'admin',
    roles: ['BENDAHARA', 'ADMIN_JENJANG'],
    menu: { grup: 'Keuangan', label: 'Jenis Tagihan', ikon: cilList },
  },
  {
    kode: 'KSR-05',
    path: '/kasir/generate-tagihan',
    portal: 'kasir',
    roles: ['BENDAHARA'],
    menu: { grup: 'Kasir', label: 'Generate Tagihan', ikon: cilSpreadsheet },
  },
  {
    kode: 'KSR-05A',
    path: '/admin/keuangan/generate-tagihan',
    portal: 'admin',
    roles: ['BENDAHARA', 'ADMIN_JENJANG'],
    menu: { grup: 'Keuangan', label: 'Generate Tagihan', ikon: cilSpreadsheet },
  },
  // ── BUG-074 / K-05 (keputusan mitra 2026-11-23): pengelolaan akun KASIR diberikan ke BENDAHARA (bukan ADMIN_JENJANG). ──
  {
    kode: 'KSR-10',
    path: '/kasir/staf',
    portal: 'kasir',
    roles: ['BENDAHARA'],
    menu: { grup: 'Kasir', label: 'Staf Kasir', ikon: cilPeople },
  },
  {
    kode: 'KSR-10A',
    path: '/admin/keuangan/staf',
    portal: 'admin',
    roles: ['BENDAHARA'],
    menu: { grup: 'Keuangan', label: 'Staf Kasir', ikon: cilPeople },
  },
  // ── ADM-37: periode ujian (admin jenjang). Mengaktifkan periode menghitung status kartu seluruh siswa. ──
  {
    kode: 'ADM-37',
    path: '/admin/ujian/periode',
    portal: 'admin',
    roles: ['ADMIN_JENJANG'],
    menu: { grup: 'Ujian', label: 'Periode Ujian', ikon: cilCalendarCheck },
  },
  // ── ADM-42/43: sesi, ruang, jadwal, penempatan peserta, dan pengawas ujian (F4-07, BUG-065). ──
  {
    kode: 'ADM-42',
    path: '/admin/ujian/penempatan',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'],
    menu: { grup: 'Ujian', label: 'Jadwal & Penempatan', ikon: cilList },
  },
  {
    kode: 'ADM-38',
    path: '/admin/ujian/kartu',
    portal: 'admin',
    roles: ['STAF_TU', 'ADMIN_JENJANG'],
    menu: { grup: 'Ujian', label: 'Cetak Kartu Ujian', ikon: cilPrint },
  },
  {
    kode: 'SO-03',
    path: '/tagihan',
    portal: 'siswa-ortu',
    roles: ['SISWA', 'ORANG_TUA'],
    menu: { grup: 'Keuangan', label: 'Tagihan', ikon: cilMoney },
  },
  {
    kode: 'SO-04',
    path: '/kartu-ujian',
    portal: 'siswa-ortu',
    roles: ['SISWA', 'ORANG_TUA'],
    menu: { grup: 'Akademik', label: 'Kartu Ujian', ikon: cilPrint },
  },

  // ── Gelombang 1 · N1 Arsip Dokumen (ADM-30, R9). Kelola: AJ & TU; Baca: + KS. ──
  {
    kode: 'ADM-30',
    path: '/admin/arsip',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH'],
    menu: { grup: 'Layanan', label: 'Arsip Dokumen', ikon: cilFolderOpen },
  },

  // ── Gelombang 2 · N10 Papan Pengumuman (R13, F5-21). Kelola: AJ, KS, WKS, TU (SUPER_ADMIN di Portal Yayasan); Baca: semua user login. ──
  {
    kode: 'ADM-58',
    path: '/admin/pengumuman',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU', 'GURU', 'WALI_KELAS', 'GURU_BK'],
    menu: { grup: 'Layanan', label: 'Papan Pengumuman', ikon: cilBullhorn },
  },
  {
    kode: 'SO-12',
    path: '/pengumuman',
    portal: 'siswa-ortu',
    roles: ['SISWA', 'ORANG_TUA'],
    menu: { grup: 'Layanan', label: 'Pengumuman', ikon: cilBullhorn },
  },

  // ── Gelombang 2 · N9 Kalender Akademik (R10, F3-12). Kelola: AJ, WKS (SUPER_ADMIN di Portal Yayasan); Baca: semua user login. ──
  {
    kode: 'ADM-59',
    path: '/admin/kalender',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU', 'GURU', 'WALI_KELAS', 'GURU_BK'],
    menu: { grup: 'Layanan', label: 'Kalender Akademik', ikon: cilCalendar },
  },
  {
    kode: 'SO-13',
    path: '/kalender',
    portal: 'siswa-ortu',
    roles: ['SISWA', 'ORANG_TUA'],
    menu: { grup: 'Layanan', label: 'Kalender Akademik', ikon: cilCalendar },
  },

  // ── Gelombang 2 · N11 Direktori Tendik (R8, F3-13). Baca-saja, data umum tanpa data pribadi; terbuka bagi seluruh peran sekolah. ──
  {
    kode: 'ADM-60',
    path: '/admin/direktori',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU', 'GURU', 'WALI_KELAS', 'GURU_BK'],
    menu: { grup: 'Layanan', label: 'Direktori Tendik', ikon: cilContact },
  },
  {
    kode: 'SO-14',
    path: '/direktori',
    portal: 'siswa-ortu',
    roles: ['SISWA'],
    menu: { grup: 'Layanan', label: 'Direktori Guru', ikon: cilContact },
  },

  // ── Profil Saya (revisi sekolah): ganti foto, data umum, ganti kata sandi. Siswa di portal siswa, guru di portal admin/guru.
  //    Sengaja setelah route nyata lain: halaman awal portal = route pertama yang boleh dibuka. ──
  {
    kode: 'SO-11',
    path: '/profil',
    portal: 'siswa-ortu',
    roles: ['SISWA', 'ORANG_TUA'],
    menu: { grup: 'Akun', label: 'Profil Saya', ikon: cilUser },
  },
  {
    kode: 'ADM-55',
    path: '/admin/profil',
    portal: 'admin',
    roles: ['GURU', 'WALI_KELAS'],
    menu: { grup: 'Akun', label: 'Profil Saya', ikon: cilUser },
  },

  // ── Portal Yayasan: YAY-01 paling depan untuk YAYASAN & SUPER_ADMIN; YAY-03 Manajemen User khusus SUPER_ADMIN; DEVELOPER mendarat di YAY-06. ──
  {
    kode: 'YAY-01',
    path: '/yayasan/dasbor',
    portal: 'yayasan',
    roles: ['YAYASAN', 'SUPER_ADMIN'],
    menu: { grup: 'Yayasan', label: 'Dasbor Yayasan', ikon: cilSpeedometer },
  },
  {
    kode: 'YAY-05',
    path: '/yayasan/keuangan',
    portal: 'yayasan',
    roles: ['YAYASAN', 'SUPER_ADMIN'],
    menu: { grup: 'Yayasan', label: 'Laporan Keuangan', ikon: cilMoney },
  },
  {
    kode: 'YAY-10',
    path: '/yayasan/pengaduan',
    portal: 'yayasan',
    roles: ['YAYASAN', 'SUPER_ADMIN'],
    menu: { grup: 'Yayasan', label: 'Pengaduan', ikon: cilCommentSquare },
  },
  {
    kode: 'YAY-08',
    path: '/yayasan/pengumuman',
    portal: 'yayasan',
    roles: ['YAYASAN', 'SUPER_ADMIN'],
    menu: { grup: 'Yayasan', label: 'Papan Pengumuman', ikon: cilBullhorn },
  },
  {
    kode: 'YAY-09',
    path: '/yayasan/kalender',
    portal: 'yayasan',
    roles: ['YAYASAN', 'SUPER_ADMIN'],
    menu: { grup: 'Yayasan', label: 'Kalender Akademik', ikon: cilCalendar },
  },
  {
    kode: 'YAY-06',
    path: '/yayasan/audit-log',
    portal: 'yayasan',
    roles: ['DEVELOPER', 'SUPER_ADMIN', 'YAYASAN'],
    menu: { grup: 'Yayasan', label: 'Audit Log', ikon: cilNotes },
  },
  {
    kode: 'YAY-03',
    path: '/yayasan/users',
    portal: 'yayasan',
    roles: ['SUPER_ADMIN'],
    menu: { grup: 'Sistem', label: 'Manajemen User', ikon: cilPeople },
  },
  {
    kode: 'YAY-07',
    path: '/yayasan/bulk-generate',
    portal: 'yayasan',
    roles: ['DEVELOPER'],
    menu: { grup: 'Yayasan', label: 'Bulk Generate Akun', ikon: cilUserPlus },
  },

  // ── F3-15: fitur di luar MVP / dikunci SCOPE.md §3. Sengaja di akhir daftar: halaman awal portal = route nyata pertama. ──
  { kode: 'ADM-28', path: '/admin/surat', portal: 'admin', roles: ['ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH'],
    menu: { grup: 'Layanan', label: 'Surat Digital', ikon: cilEnvelopeClosed } },
  { kode: 'ADM-39', path: '/admin/pengaduan', portal: 'admin', roles: ['GURU_BK', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH'],
    menu: { grup: 'Layanan', label: 'Pengaduan', ikon: cilCommentSquare } },
  { kode: 'R2', path: '/admin/presensi-guru', portal: 'admin', roles: ['ADMIN_JENJANG', 'KEPALA_SEKOLAH'],
    menu: { grup: 'Akademik', label: 'Presensi Guru', ikon: cilFingerprint }, dikunci: { keterangan: 'Presensi guru dijadwalkan untuk versi berikutnya.' } },
  // ── Gelombang 2 · N12 Prestasi Siswa. Tulis: AJ, TU, wali kelas, BK; hapus: AJ, TU; baca: + KS, WKS, guru. Siswa: /prestasi/saya. ──
  {
    kode: 'PRESTASI',
    path: '/admin/prestasi',
    portal: 'admin',
    roles: ['ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK'],
    menu: { grup: 'Data Master', label: 'Prestasi Siswa', ikon: cilStar },
  },
  {
    kode: 'SO-15',
    path: '/prestasi',
    portal: 'siswa-ortu',
    roles: ['SISWA'],
    menu: { grup: 'Akademik', label: 'Prestasi Saya', ikon: cilStar },
  },
  // ── Gelombang 3 · S2 Perpustakaan Yayasan. Layar petugas di portal jenjang (ADM-31, ADM-32), siswa (SO-07), dan portal lintas jenjang perpustakaan.<domain>. ──
  {
    kode: 'ADM-31',
    path: '/admin/perpustakaan',
    portal: 'admin',
    roles: ['STAF_TU', 'ADMIN_JENJANG'],
    menu: { grup: 'Sarana', label: 'Perpustakaan', ikon: cilLibrary },
  },
  {
    kode: 'ADM-32',
    path: '/admin/perpustakaan/sirkulasi',
    portal: 'admin',
    roles: ['STAF_TU', 'ADMIN_JENJANG'],
    menu: { grup: 'Sarana', label: 'Sirkulasi Buku', ikon: cilTask },
  },
  // ── Gelombang 3 · S1 PPDB Online. Portal pendaftar publik ada di host `ppdb.` (router.tsx); di sini layar admin unit. ──
  {
    kode: 'ADM-35',
    path: '/admin/ppdb/periode',
    portal: 'admin',
    roles: ['ADMIN_JENJANG'],
    menu: { grup: 'PPDB', label: 'Periode PPDB', ikon: cilCalendarCheck },
  },
  {
    kode: 'ADM-36',
    path: '/admin/ppdb',
    portal: 'admin',
    roles: ['ADMIN_JENJANG'],
    menu: { grup: 'PPDB', label: 'Pendaftar PPDB', ikon: cilUserPlus },
  },
  { kode: 'SO-06', path: '/pengaduan', portal: 'siswa-ortu', roles: ['SISWA', 'ORANG_TUA'],
    menu: { grup: 'Layanan', label: 'Pengaduan', ikon: cilCommentSquare } },
  {
    kode: 'SO-07',
    path: '/perpustakaan',
    portal: 'siswa-ortu',
    roles: ['SISWA'],
    menu: { grup: 'Layanan', label: 'Perpustakaan', ikon: cilLibrary },
  },
  // Portal perpustakaan.<domain> (lintas jenjang, semua peran): menu per peran, katalog dan pinjaman saya untuk semua pengguna.
  {
    kode: 'PERP-01',
    path: '/ringkasan',
    portal: 'perpustakaan',
    roles: ['PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH'],
    menu: { grup: 'Perpustakaan', label: 'Ringkasan', ikon: cilSpeedometer },
  },
  {
    kode: 'PERP-02',
    path: '/katalog',
    portal: 'perpustakaan',
    roles: SEMUA_PERAN_PUSTAKA,
    menu: { grup: 'Perpustakaan', label: 'Katalog', ikon: cilBook },
  },
  {
    kode: 'PERP-03',
    path: '/pinjaman-saya',
    portal: 'perpustakaan',
    roles: PERAN_PINJAMAN_SAYA,
    menu: { grup: 'Perpustakaan', label: 'Pinjaman Saya', ikon: cilList },
  },
  {
    kode: 'PERP-04',
    path: '/koleksi',
    portal: 'perpustakaan',
    roles: ['PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG'],
    menu: { grup: 'Petugas', label: 'Koleksi', ikon: cilLibrary },
  },
  {
    kode: 'PERP-05',
    path: '/sirkulasi',
    portal: 'perpustakaan',
    roles: ['PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG'],
    menu: { grup: 'Petugas', label: 'Sirkulasi Buku', ikon: cilTask },
  },
  { kode: 'SO-08', path: '/surat', portal: 'siswa-ortu', roles: ['SISWA', 'ORANG_TUA'],
    menu: { grup: 'Layanan', label: 'Surat', ikon: cilEnvelopeClosed } },
];
