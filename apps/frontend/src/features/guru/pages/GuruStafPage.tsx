import { CBadge, CButton, CNav, CNavItem, CNavLink } from '@coreui/react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { host } from '../../../app/host';
import { ImportWizard } from '../../../components/ui/ImportWizard';
import { hasRole } from '../../../lib/access';
import { useQueryClient } from '@tanstack/react-query';
import { useSesi } from '../../auth/sesi';
import { IMPORT_GURU } from '../../master/import-jenis';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import { STATUS_KEPEGAWAIAN, opsi, type Guru, type Staf } from '../../master/tipe';
import { aktif, keIsian, teks, teksOpsional } from '../../master/util';

const CATATAN = 'Perubahan hanya berlaku untuk jenjang ini.';
const PESAN_HAPUS =
  'Data tidak akan tampil lagi. Guru yang menjadi wali kelas atau pengampu aktif sebaiknya dinonaktifkan, bukan dihapus.';

const GURU: MasterConfig<Guru> = {
  judul: 'Data Guru',
  item: 'Guru',
  kunci: 'guru',
  path: '/guru',
  kolom: [
    { judul: 'NIP', sel: (g) => g.nip ?? '-' },
    { judul: 'NUPTK', sel: (g) => g.nuptk ?? '-' },
    { judul: 'Nama', sel: (g) => g.nama_lengkap },
    { judul: 'Jabatan', sel: (g) => g.jabatan ?? '-' },
    { judul: 'Status', sel: (g) => g.status_kepegawaian },
    { judul: 'No HP', sel: (g) => g.no_hp ?? '-' },
    { judul: 'Aktif', rata: 'tengah', sel: (g) => <CBadge color={g.is_active ? 'success' : 'secondary'}>{g.is_active ? 'Aktif' : 'Nonaktif'}</CBadge> },
    { judul: 'Akun', rata: 'tengah', sel: (g) => (g.punya_akun ? 'Sudah' : 'Belum') },
  ],
  fields: [
    { nama: 'nama_lengkap', label: 'Nama Lengkap', wajib: true, maxLength: 150 },
    { nama: 'nip', label: 'NIP', maxLength: 30 },
    { nama: 'nuptk', label: 'NUPTK', maxLength: 30 },
    { nama: 'jabatan', label: 'Jabatan', maxLength: 100 },
    { nama: 'status_kepegawaian', label: 'Status Kepegawaian', tipe: 'select', wajib: true, pilihan: opsi(STATUS_KEPEGAWAIAN) },
    { nama: 'no_hp', label: 'No HP', maxLength: 20 },
    { nama: 'email', label: 'Email', maxLength: 150 },
    { nama: 'is_active', label: 'Aktif', tipe: 'switch' },
  ],
  awal: { nama_lengkap: '', nip: '', nuptk: '', jabatan: '', status_kepegawaian: '', no_hp: '', email: '', is_active: true },
  keBody: (n) => ({
    nama_lengkap: teks(n.nama_lengkap),
    nip: teksOpsional(n.nip),
    nuptk: teksOpsional(n.nuptk),
    jabatan: teksOpsional(n.jabatan),
    status_kepegawaian: teks(n.status_kepegawaian),
    no_hp: teksOpsional(n.no_hp),
    email: teksOpsional(n.email),
    is_active: aktif(n.is_active),
  }),
  dariBaris: (g) => ({
    nama_lengkap: g.nama_lengkap, nip: keIsian(g.nip), nuptk: keIsian(g.nuptk), jabatan: keIsian(g.jabatan),
    status_kepegawaian: g.status_kepegawaian, no_hp: keIsian(g.no_hp), email: keIsian(g.email), is_active: g.is_active,
  }),
  hapus: { pesan: () => PESAN_HAPUS },
  roleUbah: ['ADMIN_JENJANG', 'STAF_TU'],
  catatanForm: CATATAN,
};

const STAF: MasterConfig<Staf> = {
  judul: 'Data Staf',
  item: 'Staf',
  kunci: 'staf',
  path: '/staf',
  kolom: [
    { judul: 'NIP', sel: (s) => s.nip ?? '-' },
    { judul: 'Nama', sel: (s) => s.nama_lengkap },
    { judul: 'Jabatan', sel: (s) => s.jabatan ?? '-' },
    { judul: 'Bagian', sel: (s) => s.bagian ?? '-' },
    { judul: 'Status', sel: (s) => s.status_kepegawaian },
    { judul: 'No HP', sel: (s) => s.no_hp ?? '-' },
    { judul: 'Aktif', rata: 'tengah', sel: (s) => <CBadge color={s.is_active ? 'success' : 'secondary'}>{s.is_active ? 'Aktif' : 'Nonaktif'}</CBadge> },
  ],
  fields: [
    { nama: 'nama_lengkap', label: 'Nama Lengkap', wajib: true, maxLength: 150 },
    { nama: 'nip', label: 'NIP', maxLength: 30 },
    { nama: 'jabatan', label: 'Jabatan', maxLength: 100 },
    { nama: 'bagian', label: 'Bagian', maxLength: 100 },
    { nama: 'status_kepegawaian', label: 'Status Kepegawaian', tipe: 'select', wajib: true, pilihan: opsi(STATUS_KEPEGAWAIAN) },
    { nama: 'no_hp', label: 'No HP', maxLength: 20 },
    { nama: 'is_active', label: 'Aktif', tipe: 'switch' },
  ],
  awal: { nama_lengkap: '', nip: '', jabatan: '', bagian: '', status_kepegawaian: '', no_hp: '', is_active: true },
  keBody: (n) => ({
    nama_lengkap: teks(n.nama_lengkap),
    nip: teksOpsional(n.nip),
    jabatan: teksOpsional(n.jabatan),
    bagian: teksOpsional(n.bagian),
    status_kepegawaian: teks(n.status_kepegawaian),
    no_hp: teksOpsional(n.no_hp),
    is_active: aktif(n.is_active),
  }),
  dariBaris: (s) => ({
    nama_lengkap: s.nama_lengkap, nip: keIsian(s.nip), jabatan: keIsian(s.jabatan), bagian: keIsian(s.bagian),
    status_kepegawaian: s.status_kepegawaian, no_hp: keIsian(s.no_hp), is_active: s.is_active,
  }),
  hapus: { pesan: () => 'Data staf tidak akan tampil lagi. Jika ia masih dirujuk data lain, sebaiknya dinonaktifkan.' },
  roleUbah: ['ADMIN_JENJANG', 'STAF_TU'],
  catatanForm: CATATAN,
};

/** ADM-08. Dua tab dalam satu halaman: `/admin/guru` dan `/admin/staf`. */
export function GuruStafPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const me = useSesi((s) => s.me);
  const qc = useQueryClient();
  const [importTampil, setImportTampil] = useState(false);
  const tabStaf = pathname.endsWith('/staf');
  // Import guru hanya AJ (TU tidak melihat tombolnya).
  const bolehImport = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);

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
      {tabStaf ? (
        <MasterCrud config={STAF} />
      ) : (
        <>
          <MasterCrud
            config={{
              ...GURU,
              aksiHeader: bolehImport && (
                <CButton size="sm" color="secondary" variant="outline" onClick={() => setImportTampil(true)}>Import</CButton>
              ),
            }}
          />
          <ImportWizard
            tampil={importTampil}
            onTutup={() => setImportTampil(false)}
            jenis={IMPORT_GURU}
            onSelesai={() => void qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'guru'] })}
          />
        </>
      )}
    </>
  );
}
