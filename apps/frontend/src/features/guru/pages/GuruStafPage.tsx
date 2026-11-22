import { CBadge, CNav, CNavItem, CNavLink } from '@coreui/react';
import { FASE_LIST, type MataPelajaran, type RoleStaf } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { host } from '../../../app/host';
import type { FieldDef } from '../../../components/ui/FormBuilder';
import { hasRole } from '../../../lib/access';
import { NAMA_ROLE } from '../../../lib/enums';
import { useSesi } from '../../auth/sesi';
import { MasterCrud, type FilterDef, type MasterConfig } from '../../master/MasterCrud';
import { ambilSemua } from '../../master/semua';
import { STATUS_KEPEGAWAIAN, opsi, type Guru, type Staf } from '../../master/tipe';
import { bodyGuru, bodyStaf, bolehKelolaStaf, dariGuru, dariStaf, peranStafDiizinkan, periksaAkunBaru, teksFaseGuru } from '../payload';

/** Filter PRM-18 yang sama untuk guru dan staf: status akun, status kepegawaian, NIP, dan jabatan. */
const FILTER_UMUM: FilterDef[] = [
  { param: 'is_active', label: 'Akun:', pilihan: [{ nilai: 'true', label: 'Aktif' }, { nilai: 'false', label: 'Nonaktif' }] },
  { param: 'status_kepegawaian', label: 'Status:', pilihan: opsi(STATUS_KEPEGAWAIAN) },
  { param: 'ada_nip', label: 'NIP:', pilihan: [{ nilai: 'true', label: 'Sudah ada' }, { nilai: 'false', label: 'Belum ada' }] },
  { param: 'jabatan', label: 'Jabatan:', pilihan: [], tipe: 'teks' },
];

const CATATAN = 'Perubahan hanya berlaku untuk jenjang ini.';
const CATATAN_AKUN = `${CATATAN} Akun login dibuat bersamaan: isi username atau email, dan kata sandi awal. `
  + 'Yang dinonaktifkan kehilangan role dan sesi login di jenjang ini sampai diaktifkan kembali, jadi alihkan dulu tugas wali kelas dan pengampunya.';
const CATATAN_KASIR = `${CATATAN} Akun baru dibuat sebagai Kasir: isi username atau email, dan kata sandi awal. `
  + 'Yang dinonaktifkan kehilangan role dan sesi login di jenjang ini sampai diaktifkan kembali.';
const PESAN_HAPUS =
  'Data tidak akan tampil lagi. Guru yang menjadi wali kelas atau pengampu aktif sebaiknya dinonaktifkan, bukan dihapus.';

/** Field akun hanya ada saat tambah: `username` dan `password` tidak bisa diubah lewat `PATCH` (lewat `/users`). */
const fieldAkun = (): FieldDef[] => [
  { nama: 'username', label: 'Username', maxLength: 50, placeholder: 'Kosongkan bila memakai email' },
  { nama: 'email', label: 'Email', maxLength: 255 },
  { nama: 'password', label: 'Kata Sandi', tipe: 'password', wajib: true, maxLength: 72, placeholder: '8-72 karakter' },
];

/**
 * ADM-08, tab Guru. Payload tambah dan ubah mengikuti DTO masing-masing (`../payload`, BUG-005). Kolom "Akun" dihapus:
 * setiap guru yang dibuat backend punya akun, yang ditampilkan sekarang `username`.
 */
const buatGuru = (mapel: MataPelajaran[]): MasterConfig<Guru> => ({
  judul: 'Data Guru',
  item: 'Guru',
  kunci: 'guru',
  path: '/guru',
  kolom: [
    { judul: 'NIP', sel: (g) => g.nip ?? '-' },
    { judul: 'NUPTK', sel: (g) => g.nuptk ?? '-' },
    { judul: 'Nama', sel: (g) => g.nama_lengkap },
    { judul: 'Username', sel: (g) => g.username ?? '-' },
    { judul: 'Jabatan', sel: (g) => g.jabatan ?? '-' },
    { judul: 'Fase', rata: 'tengah', sel: (g) => (g.fase.length > 0 ? g.fase.join(', ') : '-') },
    { judul: 'Status Kepegawaian', sel: (g) => g.status_kepegawaian ?? '-' },
    { judul: 'No HP', sel: (g) => g.no_hp ?? '-' },
    { judul: 'Akun Aktif', rata: 'tengah', sel: (g) => <CBadge color={g.is_active ? 'success' : 'secondary'}>{g.is_active ? 'Aktif' : 'Nonaktif'}</CBadge> },
  ],
  filter: [
    ...FILTER_UMUM,
    { param: 'fase', label: 'Fase:', pilihan: FASE_LIST.map((f) => ({ nilai: f, label: f })) },
    { param: 'id_mata_pelajaran', label: 'Mapel:', pilihan: mapel.map((m) => ({ nilai: m.id, label: m.nama_mapel })) },
  ],
  fields: (_nilai, mode) => [
    { nama: 'nama_lengkap', label: 'Nama Lengkap', wajib: true, maxLength: 150 },
    ...(mode === 'tambah' ? fieldAkun() : [{ nama: 'email', label: 'Email', maxLength: 255 }]),
    { nama: 'nip', label: 'NIP', maxLength: 30 },
    { nama: 'nuptk', label: 'NUPTK', maxLength: 30 },
    { nama: 'jabatan', label: 'Jabatan', maxLength: 100 },
    // PRM-19: fase otomatis dari pengampu, baca saja (tidak dikirim ke server).
    { nama: 'fase', label: 'Fase (otomatis dari pengampu)', dikunci: true },
    { nama: 'status_kepegawaian', label: 'Status Kepegawaian', tipe: 'select', pilihan: opsi(STATUS_KEPEGAWAIAN) },
    { nama: 'no_hp', label: 'No HP', maxLength: 20 },
    ...(mode === 'ubah' ? [{ nama: 'is_active', label: 'Akun Aktif', tipe: 'switch' as const }] : []),
  ],
  awal: { fase: teksFaseGuru([]), nama_lengkap: '', username: '', email: '', password: '', nip: '', nuptk: '', jabatan: '', status_kepegawaian: '', no_hp: '', is_active: true },
  periksa: periksaAkunBaru,
  keBody: (n, mode) => (mode === 'tambah' ? { ...bodyGuru(n, 'tambah') } : { ...bodyGuru(n, 'ubah') }),
  dariBaris: dariGuru,
  hapus: { pesan: () => PESAN_HAPUS },
  roleUbah: ['ADMIN_JENJANG', 'STAF_TU'],
  catatanForm: CATATAN_AKUN,
});

/**
 * Kewenangan peran staf (BUG-074 / K-05): AJ/TU hanya STAF_TU, BENDAHARA hanya KASIR, SUPER_ADMIN semua.
 * Dropdown peran hanya tampil bila pengguna punya lebih dari satu peran yang boleh diberikan.
 */
function buatStaf(peranDiizinkan: readonly RoleStaf[]): MasterConfig<Staf> {
  const pilihPeran = peranDiizinkan.length > 1;
  const peranTunggal = peranDiizinkan.length === 1 ? peranDiizinkan[0] : undefined;
  return {
    judul: peranTunggal === 'KASIR' ? 'Data Staf Kasir' : 'Data Staf',
    item: peranTunggal === 'KASIR' ? 'Staf Kasir' : 'Staf',
    kunci: 'staf',
    path: '/staf',
    kolom: [
      { judul: 'NIP', sel: (s) => s.nip ?? '-' },
      { judul: 'Nama', sel: (s) => s.nama_lengkap },
      { judul: 'Username', sel: (s) => s.username ?? '-' },
      { judul: 'Peran', sel: (s) => (s.role ? NAMA_ROLE[s.role] : '-') },
      { judul: 'Jabatan', sel: (s) => s.jabatan ?? '-' },
      { judul: 'Bagian', sel: (s) => s.bagian ?? '-' },
      { judul: 'Status Kepegawaian', sel: (s) => s.status_kepegawaian ?? '-' },
      { judul: 'No HP', sel: (s) => s.no_hp ?? '-' },
      { judul: 'Akun Aktif', rata: 'tengah', sel: (s) => <CBadge color={s.is_active ? 'success' : 'secondary'}>{s.is_active ? 'Aktif' : 'Nonaktif'}</CBadge> },
    ],
    fields: (_nilai, mode) => [
      { nama: 'nama_lengkap', label: 'Nama Lengkap', wajib: true, maxLength: 150 },
      ...(mode === 'tambah' ? fieldAkun() : [{ nama: 'email', label: 'Email', maxLength: 255 }]),
      ...(pilihPeran ? [{ nama: 'role', label: 'Peran', tipe: 'select' as const, pilihan: peranDiizinkan.map((r) => ({ nilai: r, label: NAMA_ROLE[r] })) }] : []),
      { nama: 'nip', label: 'NIP', maxLength: 30 },
      { nama: 'jabatan', label: 'Jabatan', maxLength: 100 },
      { nama: 'bagian', label: 'Bagian', maxLength: 100 },
      { nama: 'status_kepegawaian', label: 'Status Kepegawaian', tipe: 'select', pilihan: opsi(STATUS_KEPEGAWAIAN) },
      { nama: 'no_hp', label: 'No HP', maxLength: 20 },
      ...(mode === 'ubah' ? [{ nama: 'is_active', label: 'Akun Aktif', tipe: 'switch' as const }] : []),
    ],
    awal: { nama_lengkap: '', username: '', email: '', password: '', role: peranTunggal ?? '', nip: '', jabatan: '', bagian: '', status_kepegawaian: '', no_hp: '', is_active: true },
    periksa: periksaAkunBaru,
    keBody: (n, mode) => {
      const body = mode === 'tambah' ? { ...bodyStaf(n, 'tambah') } : { ...bodyStaf(n, 'ubah') };
      // Pengguna dengan satu peran tidak memilih peran: mode tambah mengirim peran tunggalnya, mode ubah tidak mengubah peran.
      if (!pilihPeran) {
        if (mode === 'tambah' && peranTunggal) body.role = peranTunggal;
        else delete body.role;
      }
      return body;
    },
    dariBaris: dariStaf,
    hapus: { pesan: () => 'Data staf tidak akan tampil lagi. Jika ia masih dirujuk data lain, sebaiknya dinonaktifkan.' },
    filter: [...FILTER_UMUM, { param: 'bagian', label: 'Bagian:', pilihan: [], tipe: 'teks' }],
    bolehKelolaBaris: (s) => bolehKelolaStaf(peranDiizinkan, s.role),
    roleUbah: ['ADMIN_JENJANG', 'STAF_TU', 'BENDAHARA'],
    catatanForm: peranTunggal === 'KASIR' ? CATATAN_KASIR : CATATAN_AKUN,
  };
}

/**
 * ADM-08 (`/admin/guru`, `/admin/staf`) dan KSR-10/KSR-10A (`/kasir/staf`, `/admin/keuangan/staf`).
 * Tombol Import tidak ada: `POST /import/batch` hanya mendukung jenis SISWA, jenis GURU belum ada di backend (BUG-007).
 */
export function GuruStafPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const me = useSesi((s) => s.me);
  const superAdmin = me !== null && hasRole(me, ['SUPER_ADMIN'], host.jenjang);
  const bendahara = me !== null && hasRole(me, ['BENDAHARA'], host.jenjang);
  const adminAtauTu = me !== null && hasRole(me, ['ADMIN_JENJANG', 'STAF_TU'], host.jenjang);
  const peranDiizinkan = useMemo(
    () => peranStafDiizinkan({ superAdmin, bendahara, adminAtauTu }),
    [superAdmin, bendahara, adminAtauTu],
  );
  const halamanKhususStaf = !(superAdmin || adminAtauTu) || pathname.startsWith('/kasir/') || pathname.startsWith('/admin/keuangan/');
  const tabStaf = halamanKhususStaf || pathname.endsWith('/staf');
  const STAF = useMemo(() => buatStaf(peranDiizinkan), [peranDiizinkan]);
  // Daftar mapel untuk filter "guru per mapel" (PRM-18); gagal memuat = filter kosong, halaman tetap jalan. Hook ada sebelum return awal.
  const mapelQ = useQuery({ queryKey: [host.jenjang ?? 'YAYASAN', 'mapel', 'pilihan-guru'], queryFn: () => ambilSemua<MataPelajaran>('/mapel', { is_active: true }), retry: false, enabled: !tabStaf });
  const GURU = useMemo(() => buatGuru(mapelQ.data?.data ?? []), [mapelQ.data]);

  if (halamanKhususStaf) {
    return (
      <>
        <h4 className="mb-3">Staf Kasir</h4>
        <MasterCrud config={STAF} />
      </>
    );
  }

  return (
    <>
      <h4 className="mb-3">Guru & Staf</h4>
      <CNav variant="tabs" className="mb-3">
        <CNavItem>
          <CNavLink href="#" active={!tabStaf} onClick={(e) => { e.preventDefault(); void navigate('/admin/guru'); }}>Guru</CNavLink>
        </CNavItem>
        <CNavItem>
          <CNavLink href="#" active={tabStaf} onClick={(e) => { e.preventDefault(); void navigate('/admin/staf'); }}>Staf</CNavLink>
        </CNavItem>
      </CNav>
      {tabStaf ? <MasterCrud config={STAF} /> : <MasterCrud config={GURU} />}
    </>
  );
}
