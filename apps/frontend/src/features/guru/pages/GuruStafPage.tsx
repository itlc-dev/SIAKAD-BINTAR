import { CAlert, CBadge, CButton, CFormInput, CFormLabel, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CNav, CNavItem, CNavLink, CSpinner } from '@coreui/react';
import { FASE_LIST, ROLE_STAF_LIST, type MataPelajaran } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { host } from '../../../app/host';
import type { FieldDef } from '../../../components/ui/FormBuilder';
import { useDialog } from '../../../components/ui/Dialogs';
import { hasRole } from '../../../lib/access';
import { ApiError, kirim } from '../../../lib/api-client';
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
/** BUG-094: menautkan akun guru yang sudah ada di jenjang lain (satu orang = satu akun, jadwalnya diperiksa lintas jenjang). */
function TautkanGuru(p: { tampil: boolean; onTutup: () => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const [f, setF] = useState({ akun: '', nip: '', jabatan: '' });
  const simpan = useMutation({
    mutationFn: () => {
      const akun = f.akun.trim();
      return kirim<Guru>('/guru/tautkan', { ...(akun.includes('@') ? { email: akun } : { username: akun }), ...(f.nip.trim() ? { nip: f.nip.trim() } : {}), ...(f.jabatan.trim() ? { jabatan: f.jabatan.trim() } : {}) });
    },
    onSuccess: async (r) => {
      setF({ akun: '', nip: '', jabatan: '' });
      p.onTutup();
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'guru'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server'),
  });
  return (
    <CModal visible={p.tampil} onClose={p.onTutup} alignment="center">
      <CModalHeader><CModalTitle>Tautkan Akun Guru dari Jenjang Lain</CModalTitle></CModalHeader>
      <CModalBody>
        <CAlert color="info" className="py-2 small">
          Untuk guru yang sudah punya akun di jenjang lain: akun yang sama dijadikan guru di jenjang ini, tanpa akun kedua. Dengan begitu bentrok jadwal
          mengajar di dua jenjang dapat terdeteksi.
        </CAlert>
        <CFormLabel htmlFor="tautkan-akun">Username atau email akun <span className="text-danger">*</span></CFormLabel>
        <CFormInput id="tautkan-akun" value={f.akun} onChange={(e) => setF({ ...f, akun: e.target.value })} className="mb-2" />
        <CFormLabel htmlFor="tautkan-nip">NIP di jenjang ini (opsional)</CFormLabel>
        <CFormInput id="tautkan-nip" value={f.nip} maxLength={30} onChange={(e) => setF({ ...f, nip: e.target.value })} className="mb-2" />
        <CFormLabel htmlFor="tautkan-jabatan">Jabatan di jenjang ini (opsional)</CFormLabel>
        <CFormInput id="tautkan-jabatan" value={f.jabatan} maxLength={100} onChange={(e) => setF({ ...f, jabatan: e.target.value })} />
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup}>Batal</CButton>
        <CButton color="primary" disabled={f.akun.trim().length < 3 || simpan.isPending} onClick={() => simpan.mutate()}>{simpan.isPending ? <CSpinner size="sm" /> : 'Tautkan'}</CButton>
      </CModalFooter>
    </CModal>
  );
}

export function GuruStafPage() {
  const { pathname } = useLocation();
  const [tautkanTampil, setTautkanTampil] = useState(false);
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
      {!tabStaf && bolehPeran && (
        <div className="mb-2">
          <CButton size="sm" color="secondary" variant="outline" onClick={() => setTautkanTampil(true)}>Tautkan Akun Guru dari Jenjang Lain</CButton>
        </div>
      )}
      {tabStaf ? <MasterCrud config={STAF} /> : <MasterCrud config={GURU} />}
      <TautkanGuru tampil={tautkanTampil} onTutup={() => setTautkanTampil(false)} />
    </>
  );
}
