import { CAlert, CBadge, CButton, CFormCheck, CFormInput, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CNav, CNavItem, CNavLink, CSpinner, CTable } from '@coreui/react';
import type { ApiFieldError, StatusSiswa } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { FormBuilder, validasi, type FieldDef, type NilaiForm } from '../../../components/ui/FormBuilder';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ambil, ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import { AGAMA, JENIS_KELAMIN, opsi, type OrangTua } from '../../master/tipe';
import { kunciMutasi } from '../../mutasi/components/kunci';
import { ambilSiswa, buatSiswaLengkap, hapusSiswa, simpanOrangTuaSiswa, ubahSiswa, ubahStatusSiswa, type OrangTuaSiswa, type SiswaDetail } from '../api';
import { HapusSiswaModal, labelStatusSiswa, UbahStatusSiswaModal, WARNA_STATUS_SISWA } from '../components/SiswaStatusHapusModal';
import { bodyBuatSiswa, bodySimpanOrtu, bodyUbahSiswa, dariDetail, hubunganGanda, keHubungan, periksaSiswa } from '../payload';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

const FIELDS: FieldDef[] = [
  { nama: 'nisn', label: 'NISN', wajib: true, maxLength: 10 },
  { nama: 'nis', label: 'NIS', wajib: true, maxLength: 20 },
  { nama: 'nama_lengkap', label: 'Nama Lengkap', wajib: true, maxLength: 150 },
  { nama: 'tempat_lahir', label: 'Tempat Lahir', maxLength: 100 },
  { nama: 'tanggal_lahir', label: 'Tanggal Lahir', tipe: 'date', wajib: true },
  { nama: 'jenis_kelamin', label: 'Jenis Kelamin', tipe: 'select', wajib: true, pilihan: JENIS_KELAMIN.map((j) => ({ ...j })) },
  { nama: 'agama', label: 'Agama', tipe: 'select', pilihan: opsi(AGAMA) },
  { nama: 'alamat', label: 'Alamat', tipe: 'textarea', maxLength: 500 },
  { nama: 'no_hp', label: 'No HP', maxLength: 20 },
  { nama: 'email', label: 'Email', maxLength: 150 },
  { nama: 'tahun_masuk', label: 'Tahun Masuk', tipe: 'number', min: 2000, max: 2100 },
];

const AWAL: NilaiForm = { nisn: '', nis: '', nama_lengkap: '', tempat_lahir: '', tanggal_lahir: '', jenis_kelamin: '', agama: '', alamat: '', no_hp: '', email: '', tahun_masuk: '' };

/**
 * ADM-06: `/admin/siswa/baru`, `/admin/siswa/:id`, `/admin/siswa/:id/ubah`. NISN dan NIK tidak dipakai di judul tab browser
 * dan tidak ada di URL (URL memakai `id`). Payload mengikuti `siswa.dto.ts` (`../payload`, BUG-002).
 */
export function SiswaFormDetailPage({ mode }: { mode: 'baru' | 'detail' | 'ubah' }) {
  const { id = '' } = useParams();
  const siswa = useQuery({ queryKey: [host.jenjang ?? 'YAYASAN', 'siswa', 'detail', id], queryFn: () => ambilSiswa(id), enabled: mode !== 'baru' });

  if (mode === 'baru') return <FormSiswa />;
  if (siswa.isLoading) return <CSpinner />;
  if (siswa.isError || !siswa.data) {
    return (
      <CAlert color="danger">
        {pesanGalat(siswa.error)} <Link to="/admin/siswa">Kembali ke daftar</Link>
      </CAlert>
    );
  }
  return mode === 'ubah' ? <FormSiswa siswa={siswa.data.data} /> : <DetailSiswa siswa={siswa.data.data} />;
}

function FormSiswa({ siswa }: { siswa?: SiswaDetail }) {
  const [nilai, setNilai] = useState<NilaiForm>(() => (siswa ? dariDetail(siswa) : AWAL));
  // NISN = username akun, tidak bisa diubah (`UpdateSiswaDto` tidak punya `nisn`).
  const fields = siswa ? FIELDS.map((f) => (f.nama === 'nisn' ? { ...f, dikunci: true } : f)) : FIELDS;
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);
  const navigate = useNavigate();
  const dialog = useDialog();
  const qc = useQueryClient();

  const simpan = useMutation({
    mutationFn: () => (siswa ? ubahSiswa(siswa.id, bodyUbahSiswa(nilai)) : buatSiswaLengkap(bodyBuatSiswa(nilai))),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'siswa'] });
      dialog.sukses('Data berhasil disimpan');
      void navigate(`/admin/siswa/${r.data.id}`);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.errors?.length) setGalat(e.errors);
      else dialog.gagal(pesanGalat(e));
    },
  });

  function kirimForm() {
    const lokal = [...validasi(fields, nilai), ...periksaSiswa(nilai, undefined, host.jenjang ?? undefined)];
    setGalat(lokal.length ? lokal : null);
    if (lokal.length === 0) simpan.mutate();
  }

  return (
    <>
      <h4 className="mb-3">{siswa ? 'Ubah Siswa' : 'Tambah Siswa'}</h4>
      <PanelCard judul="Data Siswa">
        <FormBuilder fields={fields} nilai={nilai} errors={galat} onUbah={(nama, v) => setNilai((s) => ({ ...s, [nama]: v }))} />
        <div className="d-flex justify-content-end gap-2">
          <CButton color="secondary" variant="outline" disabled={simpan.isPending} onClick={() => void navigate(siswa ? `/admin/siswa/${siswa.id}` : '/admin/siswa')}>Batal</CButton>
          <CButton color="primary" disabled={simpan.isPending} onClick={kirimForm}>
            {simpan.isPending && <CSpinner size="sm" className="me-2" />}Simpan
          </CButton>
        </div>
      </PanelCard>
    </>
  );
}

// Tab Kehadiran dan Tagihan tidak ada: `GET /absensi/rekap` dan `GET /keuangan/tagihan` belum ada di backend (modul `absensi` dan
// `keuangan` belum dibuat). Tab ditambahkan kembali setelah endpoint-nya ada (BUG-010).
type Tab = 'profil' | 'orang-tua';

function DetailSiswa({ siswa }: { siswa: SiswaDetail }) {
  const me = useSesi((s) => s.me);
  const [tab, setTab] = useState<Tab>('profil');
  const [bukaStatus, setBukaStatus] = useState(false);
  const [bukaHapus, setBukaHapus] = useState(false);
  const navigate = useNavigate();
  const dialog = useDialog();
  const qc = useQueryClient();
  const bolehUbah = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'STAF_TU'], host.jenjang);
  const kunciSiswa = [host.jenjang ?? 'YAYASAN', 'siswa'] as const;

  const ubahStatus = useMutation({
    mutationFn: ({ status_siswa, alasan }: { status_siswa: StatusSiswa; alasan?: string }) =>
      ubahStatusSiswa(siswa.id, { status_siswa, alasan }),
    onSuccess: async (r) => {
      setBukaStatus(false);
      await qc.invalidateQueries({ queryKey: kunciSiswa });
      await qc.invalidateQueries({ queryKey: kunciMutasi() });
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'rombel'] });
      dialog.sukses(r.message || 'Status siswa berhasil diperbarui');
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const hapus = useMutation({
    mutationFn: ({ konfirmasi, alasan }: { konfirmasi: string; alasan?: string }) =>
      hapusSiswa(siswa.id, { konfirmasi, alasan }),
    onSuccess: async () => {
      setBukaHapus(false);
      await qc.invalidateQueries({ queryKey: kunciSiswa });
      dialog.sukses('Data berhasil dihapus');
      void navigate('/admin/siswa');
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const tabs: { kode: Tab; label: string }[] = [
    { kode: 'profil', label: 'Profil' },
    { kode: 'orang-tua', label: 'Orang Tua/Wali' },
  ];

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
        <div className="d-flex align-items-center gap-2">
          <h4 className="mb-0">{siswa.nama_lengkap}</h4>
          <CBadge color={WARNA_STATUS_SISWA[siswa.status_siswa] ?? 'secondary'}>{labelStatusSiswa(siswa.status_siswa)}</CBadge>
        </div>
        <div className="d-flex gap-2">
          <CButton size="sm" color="secondary" variant="outline" onClick={() => void navigate('/admin/siswa')}>Kembali</CButton>
          {bolehUbah && (
            <>
              <CButton size="sm" color="primary" onClick={() => void navigate(`/admin/siswa/${siswa.id}/ubah`)}>Ubah</CButton>
              <CButton size="sm" color="secondary" variant="outline" onClick={() => setBukaStatus(true)}>Ubah Status</CButton>
              <CButton size="sm" color="danger" variant="outline" onClick={() => setBukaHapus(true)}>Hapus</CButton>
            </>
          )}
        </div>
      </div>
      <CNav variant="tabs" className="mb-3">
        {tabs.map((t) => (
          <CNavItem key={t.kode}>
            <CNavLink href="#" active={tab === t.kode} onClick={(e) => { e.preventDefault(); setTab(t.kode); }}>{t.label}</CNavLink>
          </CNavItem>
        ))}
      </CNav>
      {tab === 'profil' && <Profil siswa={siswa} />}
      {tab === 'orang-tua' && <OrangTuaTab siswa={siswa} bolehUbah={bolehUbah} />}
      <UbahStatusSiswaModal
        siswa={bukaStatus ? siswa : null}
        pending={ubahStatus.isPending}
        onSimpan={(status_siswa, alasan) => ubahStatus.mutate({ status_siswa, alasan })}
        onTutup={() => setBukaStatus(false)}
      />
      <HapusSiswaModal
        siswa={bukaHapus ? siswa : null}
        pending={hapus.isPending}
        onHapus={(konfirmasi, alasan) => hapus.mutate({ konfirmasi, alasan })}
        onUbahStatus={() => {
          setBukaHapus(false);
          setBukaStatus(true);
        }}
        onTutup={() => setBukaHapus(false)}
      />
    </>
  );
}

function Profil({ siswa }: { siswa: SiswaDetail }) {
  const baris: [string, string][] = [
    ['NISN', siswa.nisn ?? '-'], ['NIS', siswa.nis], ['Nama Lengkap', siswa.nama_lengkap],
    ['Tempat, Tanggal Lahir', `${siswa.tempat_lahir ?? '-'}, ${siswa.tanggal_lahir ? tanggalIndonesia(siswa.tanggal_lahir) : '-'}`],
    ['Jenis Kelamin', siswa.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'], ['Agama', siswa.agama ?? '-'],
    ['Alamat', siswa.alamat ?? '-'], ['No HP', siswa.no_hp ?? '-'], ['Email', siswa.email ?? '-'],
    ['Tahun Masuk', siswa.tahun_masuk ?? '-'], ['Status', labelStatusSiswa(siswa.status_siswa)],
  ];
  return (
    <PanelCard judul="Profil Siswa">
      <dl className="row mb-0">
        {baris.map(([k, v]) => (
          <div key={k} className="d-contents">
            <dt className="col-sm-3">{k}</dt>
            <dd className="col-sm-9">{v}</dd>
          </div>
        ))}
      </dl>
    </PanelCard>
  );
}

type EntriOrtu = OrangTuaSiswa;

/**
 * Daftar diambil dari `orang_tua` pada `GET /siswa/:id` (tidak ada `GET /siswa/:id/orang-tua`, BUG-001).
 * Ubah: pilih dari `GET /orang-tua`, tepat satu wali utama, simpan seluruh daftar. Penghasilan tidak ditampilkan di sini.
 * Hubungan (AYAH/IBU/WALI) hanya ditampilkan: diubah di halaman Orang Tua/Wali (BUG-034), dan satu siswa hanya boleh satu AYAH dan satu IBU.
 */
function OrangTuaTab({ siswa, bolehUbah }: { siswa: SiswaDetail; bolehUbah: boolean }) {
  const idSiswa = siswa.id;
  const [edit, setEdit] = useState<EntriOrtu[] | null>(null);
  const [picker, setPicker] = useState(false);
  const dialog = useDialog();
  const qc = useQueryClient();
  const daftar = siswa.orang_tua;

  const simpan = useMutation({
    mutationFn: (d: EntriOrtu[]) => simpanOrangTuaSiswa(idSiswa, bodySimpanOrtu(d)),
    onSuccess: async () => {
      setEdit(null);
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'siswa', 'detail', idSiswa] });
      dialog.sukses('Data berhasil disimpan');
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  function kirimSimpan() {
    if (!edit) return;
    // Tepat satu wali utama bila daftar tidak kosong. Server tetap menolak jika dilanggar.
    const jumlah = edit.filter((e) => e.is_wali_utama).length;
    const ganda = hubunganGanda(edit);
    if (edit.length > 0 && jumlah !== 1) dialog.gagal(jumlah === 0 ? 'Pilih satu wali utama' : 'Hanya boleh satu wali utama');
    else if (ganda) dialog.gagal(`Satu siswa hanya boleh punya satu ${ganda}. Lepas salah satu, atau perbaiki hubungannya di halaman Orang Tua/Wali.`);
    else simpan.mutate(edit);
  }

  const jadiUtama = (id: string) => setEdit((d) => d && d.map((e) => ({ ...e, is_wali_utama: e.id_orang_tua === id })));
  const mulaiUbah = () => setEdit(daftar.map((o) => ({ ...o })));

  return (
    <PanelCard
      judul="Orang Tua/Wali"
      aksi={
        bolehUbah &&
        (edit ? (
          <>
            <CButton size="sm" color="secondary" variant="outline" onClick={() => setPicker(true)}>+ Tambah</CButton>
            <CButton size="sm" color="secondary" variant="outline" disabled={simpan.isPending} onClick={() => setEdit(null)}>Batal</CButton>
            <CButton size="sm" color="primary" disabled={simpan.isPending} onClick={kirimSimpan}>Simpan</CButton>
          </>
        ) : (
          <CButton size="sm" color="primary" onClick={mulaiUbah}>Ubah</CButton>
        ))
      }
    >
      <CTable small bordered className="table-aksen mb-0">
          <thead>
            <tr><th>Nama</th><th>Hubungan</th><th className="text-center">Wali Utama</th>{edit && <th className="text-center">Aksi</th>}</tr>
          </thead>
          <tbody>
            {(edit ?? daftar).length === 0 ? (
              <tr><td colSpan={edit ? 4 : 3} className="text-center text-body-secondary">Belum ada orang tua/wali terhubung</td></tr>
            ) : (
              (edit ?? daftar).map((o) => (
                <tr key={o.id_orang_tua}>
                  <td>{o.nama_lengkap}</td>
                  <td>{o.hubungan ?? '-'}</td>
                  <td className="text-center">
                    {edit ? (
                      <CFormCheck type="radio" name="wali-utama" aria-label={`Wali utama ${o.nama_lengkap}`} checked={o.is_wali_utama} onChange={() => jadiUtama(o.id_orang_tua)} />
                    ) : o.is_wali_utama ? <CBadge color="success">Ya</CBadge> : '-'}
                  </td>
                  {edit && (
                    <td className="text-center">
                      <CButton size="sm" color="danger" variant="outline" onClick={() => setEdit((d) => d && d.filter((e) => e.id_orang_tua !== o.id_orang_tua))}>Lepas</CButton>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </CTable>
      {edit && <div className="small text-body-secondary mt-2">Hubungan (Ayah/Ibu/Wali) diubah di halaman Orang Tua/Wali.</div>}
      {picker && (
        <PilihOrangTuaModal
          sudah={new Set((edit ?? []).map((e) => e.id_orang_tua))}
          onPilih={(o) =>
            setEdit((d) => (d && !d.some((e) => e.id_orang_tua === o.id) ? [...d, { id_orang_tua: o.id, nama_lengkap: o.nama_lengkap, hubungan: keHubungan(o.hubungan), is_wali_utama: d.length === 0 }] : d))
          }
          onTutup={() => setPicker(false)}
        />
      )}
    </PanelCard>
  );
}

function PilihOrangTuaModal(p: { sudah: Set<string>; onPilih: (o: OrangTua) => void; onTutup: () => void }) {
  const [cari, setCari] = useState('');
  const [tunda, setTunda] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTunda(cari), 300);
    return () => clearTimeout(t);
  }, [cari]);
  const hasil = useQuery({ queryKey: [host.jenjang ?? 'YAYASAN', 'orang-tua', 'picker', tunda], queryFn: () => ambil<OrangTua[]>('/orang-tua', { params: { q: tunda || undefined, limit: 10 } }) });
  return (
    <CModal visible backdrop="static" onClose={p.onTutup}>
      <CModalHeader><CModalTitle>Pilih Orang Tua/Wali</CModalTitle></CModalHeader>
      <CModalBody>
        <CFormInput placeholder="Cari nama atau no HP" value={cari} onChange={(e) => setCari(e.target.value)} className="mb-2" />
        {hasil.isFetching && <CSpinner size="sm" />}
        <ul className="list-group">
          {(hasil.data?.data ?? []).map((o) => (
            <li key={o.id} className="list-group-item d-flex justify-content-between align-items-center">
              <span>{o.nama_lengkap} <small className="text-body-secondary">{o.hubungan}</small></span>
              <CButton size="sm" color="primary" disabled={p.sudah.has(o.id)} onClick={() => p.onPilih(o)}>{p.sudah.has(o.id) ? 'Sudah ada' : 'Tambah'}</CButton>
            </li>
          ))}
        </ul>
      </CModalBody>
      <CModalFooter><CButton color="secondary" variant="outline" onClick={p.onTutup}>Tutup</CButton></CModalFooter>
    </CModal>
  );
}

// Satu halaman, tiga route (HALAMAN memetakan kode → komponen tanpa props).
export const SiswaBaruPage = () => <SiswaFormDetailPage mode="baru" />;
export const SiswaDetailPage = () => <SiswaFormDetailPage mode="detail" />;
export const SiswaUbahPage = () => <SiswaFormDetailPage mode="ubah" />;
