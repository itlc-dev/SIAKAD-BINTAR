import { CBadge, CNav, CNavItem, CNavLink } from '@coreui/react';
import { FASE_LIST, ROLE_STAF_LIST, type MataPelajaran } from '@siakad/shared-types';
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
import { bodyGuru, bodyStaf, bolehKelolaStaf, dariGuru, dariStaf, periksaAkunBaru, teksFaseGuru } from '../payload';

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

/** Peran keuangan (KASIR, BENDAHARA) hanya boleh diberikan AJ: TU tidak melihat field peran dan akunnya tetap STAF_TU. */
function buatStaf(bolehPeran: boolean): MasterConfig<Staf> {
  return {
    judul: 'Data Staf',
    item: 'Staf',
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
      ...(bolehPeran ? [{ nama: 'role', label: 'Peran', tipe: 'select' as const, pilihan: ROLE_STAF_LIST.map((r) => ({ nilai: r, label: NAMA_ROLE[r] })) }] : []),
      { nama: 'nip', label: 'NIP', maxLength: 30 },
      { nama: 'jabatan', label: 'Jabatan', maxLength: 100 },
      { nama: 'bagian', label: 'Bagian', maxLength: 100 },
      { nama: 'status_kepegawaian', label: 'Status Kepegawaian', tipe: 'select', pilihan: opsi(STATUS_KEPEGAWAIAN) },
      { nama: 'no_hp', label: 'No HP', maxLength: 20 },
      ...(mode === 'ubah' ? [{ nama: 'is_active', label: 'Akun Aktif', tipe: 'switch' as const }] : []),
    ],
    awal: { nama_lengkap: '', username: '', email: '', password: '', role: '', nip: '', jabatan: '', bagian: '', status_kepegawaian: '', no_hp: '', is_active: true },
    periksa: periksaAkunBaru,
    keBody: (n, mode) => {
      const body = mode === 'tambah' ? { ...bodyStaf(n, 'tambah') } : { ...bodyStaf(n, 'ubah') };
      // Tanpa hak mengatur peran, `role` tidak dikirim sama sekali (akun tetap STAF_TU / peran semula).
      if (!bolehPeran) delete body.role;
      return body;
    },
    dariBaris: dariStaf,
    hapus: { pesan: () => 'Data staf tidak akan tampil lagi. Jika ia masih dirujuk data lain, sebaiknya dinonaktifkan.' },
    filter: [...FILTER_UMUM, { param: 'bagian', label: 'Bagian:', pilihan: [], tipe: 'teks' }],
    bolehKelolaBaris: (s) => bolehKelolaStaf(bolehPeran, s.role),
    roleUbah: ['ADMIN_JENJANG', 'STAF_TU'],
    catatanForm: CATATAN_AKUN,
  };
}

/**
 * ADM-08. Dua tab dalam satu halaman: `/admin/guru` dan `/admin/staf`. Tombol Import tidak ada: `POST /import/batch` hanya
 * mendukung jenis SISWA, jenis GURU belum ada di backend (BUG-007).
 */
export function GuruStafPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const me = useSesi((s) => s.me);
  const tabStaf = pathname.endsWith('/staf');
  const bolehPeran = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);
  const STAF = useMemo(() => buatStaf(bolehPeran), [bolehPeran]);
  // Daftar mapel untuk filter "guru per mapel" (PRM-18); gagal memuat = filter kosong, halaman tetap jalan.
  const mapelQ = useQuery({ queryKey: [host.jenjang ?? 'YAYASAN', 'mapel', 'pilihan-guru'], queryFn: () => ambilSemua<MataPelajaran>('/mapel', { is_active: true }), retry: false, enabled: !tabStaf });
  const GURU = useMemo(() => buatGuru(mapelQ.data?.data ?? []), [mapelQ.data]);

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
