import { CAlert, CBadge, CButton, CFormCheck, CFormInput, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CNav, CNavItem, CNavLink, CSpinner, CTable } from '@coreui/react';
import type { ApiFieldError } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { FormBuilder, keAngka, validasi, type FieldDef, type NilaiForm } from '../../../components/ui/FormBuilder';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ambil, ApiError } from '../../../lib/api-client';
import { hariIni, tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import { AGAMA, HUBUNGAN_ORTU, JENIS_KELAMIN, opsi, type OrangTua } from '../../master/tipe';
import { keIsian, teks, teksOpsional } from '../../master/util';
import { ambilSiswa, buatSiswaLengkap, daftarOrangTuaSiswa, simpanOrangTuaSiswa, ubahSiswa, type BuatSiswaLengkap, type OrangTuaSiswa, type SiswaDetail } from '../api';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

const FIELDS: FieldDef[] = [
  { nama: 'nisn', label: 'NISN', wajib: true, maxLength: 10 },
  { nama: 'nis', label: 'NIS', wajib: true, maxLength: 20 },
  { nama: 'nama_lengkap', label: 'Nama Lengkap', wajib: true, maxLength: 150 },
  { nama: 'tempat_lahir', label: 'Tempat Lahir', wajib: true, maxLength: 100 },
  { nama: 'tanggal_lahir', label: 'Tanggal Lahir', tipe: 'date', wajib: true },
  { nama: 'jenis_kelamin', label: 'Jenis Kelamin', tipe: 'select', wajib: true, pilihan: JENIS_KELAMIN.map((j) => ({ ...j })) },
  { nama: 'agama', label: 'Agama', tipe: 'select', wajib: true, pilihan: opsi(AGAMA) },
  { nama: 'alamat', label: 'Alamat', tipe: 'textarea', maxLength: 500 },
  { nama: 'no_hp', label: 'No HP', maxLength: 20 },
  { nama: 'email', label: 'Email', maxLength: 150 },
  { nama: 'tahun_masuk', label: 'Tahun Masuk', tipe: 'number', wajib: true, min: 2000, max: 2100 },
  { nama: 'status_siswa', label: 'Status Siswa', tipe: 'select', wajib: true, pilihan: opsi(['AKTIF', 'LULUS', 'PINDAH']) },
];

const AWAL: NilaiForm = { nisn: '', nis: '', nama_lengkap: '', tempat_lahir: '', tanggal_lahir: '', jenis_kelamin: '', agama: '', alamat: '', no_hp: '', email: '', tahun_masuk: '', status_siswa: 'AKTIF' };

/** Validasi klien yang meniru kontrak (server tetap penentu). */
function periksa(n: NilaiForm): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  const nisn = teks(n.nisn);
  if (nisn && !/^\d{10}$/.test(nisn)) galat.push({ field: 'nisn', message: 'NISN harus 10 digit angka' });
  const lahir = teks(n.tanggal_lahir);
  if (lahir && lahir > hariIni()) galat.push({ field: 'tanggal_lahir', message: 'Tanggal lahir tidak boleh di masa depan' });
  const email = teks(n.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) galat.push({ field: 'email', message: 'Format email tidak valid' });
  const hp = teks(n.no_hp);
  if (hp && !/^(\+62|62|0)8\d{7,12}$/.test(hp.replace(/[\s-]/g, ''))) galat.push({ field: 'no_hp', message: 'Format nomor HP Indonesia tidak valid' });
  return galat;
}

const keBody = (n: NilaiForm): BuatSiswaLengkap => ({
  nisn: teks(n.nisn),
  nis: teks(n.nis),
  nama_lengkap: teks(n.nama_lengkap),
  tempat_lahir: teks(n.tempat_lahir),
  tanggal_lahir: teks(n.tanggal_lahir),
  jenis_kelamin: teks(n.jenis_kelamin) === 'P' ? 'P' : 'L',
  agama: teks(n.agama),
  alamat: teksOpsional(n.alamat),
  no_hp: teksOpsional(n.no_hp),
  email: teksOpsional(n.email),
  tahun_masuk: keAngka(teks(n.tahun_masuk)),
  status_siswa: (['AKTIF', 'LULUS', 'PINDAH'] as const).find((s) => s === teks(n.status_siswa)) ?? 'AKTIF',
});

const dariDetail = (s: SiswaDetail): NilaiForm => ({
  nisn: s.nisn, nis: s.nis, nama_lengkap: s.nama_lengkap, tempat_lahir: s.tempat_lahir, tanggal_lahir: s.tanggal_lahir,
  jenis_kelamin: s.jenis_kelamin, agama: s.agama, alamat: keIsian(s.alamat), no_hp: keIsian(s.no_hp), email: keIsian(s.email),
  tahun_masuk: String(s.tahun_masuk), status_siswa: s.status_siswa,
});

/**
 * ADM-06: `/admin/siswa/baru`, `/admin/siswa/:id`, `/admin/siswa/:id/ubah`. NISN dan NIK tidak dipakai di judul tab browser
 * dan tidak ada di URL (URL memakai `id`). SEMENTARA: bentuk payload menunggu F2-03 (mock MSW).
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
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);
  const navigate = useNavigate();
  const dialog = useDialog();
  const qc = useQueryClient();

  const simpan = useMutation({
    mutationFn: () => (siswa ? ubahSiswa(siswa.id, keBody(nilai)) : buatSiswaLengkap(keBody(nilai))),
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
    const lokal = [...validasi(FIELDS, nilai), ...periksa(nilai)];
    setGalat(lokal.length ? lokal : null);
    if (lokal.length === 0) simpan.mutate();
  }

  return (
    <>
      <h4 className="mb-3">{siswa ? 'Ubah Siswa' : 'Tambah Siswa'}</h4>
      <PanelCard judul="Data Siswa">
        <FormBuilder fields={FIELDS} nilai={nilai} errors={galat} onUbah={(nama, v) => setNilai((s) => ({ ...s, [nama]: v }))} />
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

type Tab = 'profil' | 'orang-tua' | 'kehadiran' | 'tagihan';

function DetailSiswa({ siswa }: { siswa: SiswaDetail }) {
  const me = useSesi((s) => s.me);
  const [tab, setTab] = useState<Tab>('profil');
  const navigate = useNavigate();
  const ada = (roles: Parameters<typeof hasRole>[1]) => me !== null && hasRole(me, ['SUPER_ADMIN', ...roles], host.jenjang);
  const bolehUbah = ada(['ADMIN_JENJANG', 'STAF_TU']);
  // Tab yang endpoint-nya tidak boleh diakses role user tidak ditampilkan (bukan kosong).
  const tabs: { kode: Tab; label: string }[] = [
    { kode: 'profil', label: 'Profil' },
    { kode: 'orang-tua', label: 'Orang Tua/Wali' },
    ...(ada(['ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WALI_KELAS', 'GURU_BK']) ? [{ kode: 'kehadiran' as const, label: 'Kehadiran' }] : []),
    ...(ada(['ADMIN_JENJANG', 'KEPALA_SEKOLAH']) ? [{ kode: 'tagihan' as const, label: 'Tagihan' }] : []),
  ];

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h4 className="mb-0">{siswa.nama_lengkap}</h4>
        <div className="d-flex gap-2">
          <CButton size="sm" color="secondary" variant="outline" onClick={() => void navigate('/admin/siswa')}>Kembali</CButton>
          {bolehUbah && <CButton size="sm" color="primary" onClick={() => void navigate(`/admin/siswa/${siswa.id}/ubah`)}>Ubah</CButton>}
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
      {tab === 'orang-tua' && <OrangTuaTab idSiswa={siswa.id} bolehUbah={bolehUbah} />}
      {tab === 'kehadiran' && <RekapTab judul="Rekap Kehadiran" path="/absensi/rekap" idSiswa={siswa.id} kolom={['Bulan', 'Hadir', 'Sakit', 'Izin', 'Alpha']} />}
      {tab === 'tagihan' && <RekapTab judul="Tagihan" path="/keuangan/tagihan" idSiswa={siswa.id} kolom={['Tagihan', 'Jumlah', 'Status']} />}
    </>
  );
}

function Profil({ siswa }: { siswa: SiswaDetail }) {
  const baris: [string, string][] = [
    ['NISN', siswa.nisn], ['NIS', siswa.nis], ['Nama Lengkap', siswa.nama_lengkap],
    ['Tempat, Tanggal Lahir', `${siswa.tempat_lahir}, ${tanggalIndonesia(siswa.tanggal_lahir)}`],
    ['Jenis Kelamin', siswa.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'], ['Agama', siswa.agama],
    ['Alamat', siswa.alamat ?? '-'], ['No HP', siswa.no_hp ?? '-'], ['Email', siswa.email ?? '-'],
    ['Tahun Masuk', String(siswa.tahun_masuk)], ['Status', siswa.status_siswa], ['Rombel Aktif', siswa.rombel],
    ['Akun', siswa.punya_akun ? 'Sudah punya akun' : 'Belum punya akun'],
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

interface EntriOrtu { id_orang_tua: string; nama_lengkap: string; no_hp: string; hubungan: string; is_wali_utama: boolean }

/** Ubah: pilih dari `GET /orang-tua`, set hubungan, tepat satu wali utama, simpan seluruh daftar. Penghasilan tidak ditampilkan di sini. */
function OrangTuaTab({ idSiswa, bolehUbah }: { idSiswa: string; bolehUbah: boolean }) {
  const [edit, setEdit] = useState<EntriOrtu[] | null>(null);
  const [picker, setPicker] = useState(false);
  const dialog = useDialog();
  const qc = useQueryClient();
  const kunci = [host.jenjang ?? 'YAYASAN', 'siswa', 'orang-tua', idSiswa];
  const q = useQuery({ queryKey: kunci, queryFn: () => daftarOrangTuaSiswa(idSiswa) });
  const daftar = q.data?.data ?? [];

  const simpan = useMutation({
    mutationFn: (d: EntriOrtu[]) => simpanOrangTuaSiswa(idSiswa, d.map((e) => ({ id_orang_tua: e.id_orang_tua, hubungan: e.hubungan, is_wali_utama: e.is_wali_utama }))),
    onSuccess: async () => {
      setEdit(null);
      await qc.invalidateQueries({ queryKey: kunci });
      dialog.sukses('Data berhasil disimpan');
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  function kirimSimpan() {
    if (!edit) return;
    // Tepat satu wali utama bila daftar tidak kosong. Server tetap menolak jika dilanggar.
    const jumlah = edit.filter((e) => e.is_wali_utama).length;
    if (edit.length > 0 && jumlah !== 1) dialog.gagal(jumlah === 0 ? 'Pilih satu wali utama' : 'Hanya boleh satu wali utama');
    else simpan.mutate(edit);
  }

  const ubahEntri = (id: string, p: Partial<EntriOrtu>) => setEdit((d) => d && d.map((e) => (e.id_orang_tua === id ? { ...e, ...p } : e)));
  const jadiUtama = (id: string) => setEdit((d) => d && d.map((e) => ({ ...e, is_wali_utama: e.id_orang_tua === id })));
  const mulaiUbah = () => setEdit(daftar.map((o: OrangTuaSiswa) => ({ ...o })));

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
      {q.isError ? (
        <p className="text-danger mb-0">{pesanGalat(q.error)}</p>
      ) : (
        <CTable small bordered className="table-aksen mb-0">
          <thead>
            <tr><th>Nama</th><th>Hubungan</th><th>No HP</th><th className="text-center">Wali Utama</th>{edit && <th className="text-center">Aksi</th>}</tr>
          </thead>
          <tbody>
            {(edit ?? daftar).length === 0 ? (
              <tr><td colSpan={edit ? 5 : 4} className="text-center text-body-secondary">Belum ada orang tua/wali terhubung</td></tr>
            ) : (
              (edit ?? daftar).map((o) => (
                <tr key={o.id_orang_tua}>
                  <td>{o.nama_lengkap}</td>
                  <td>
                    {edit ? (
                      <CFormSelect size="sm" aria-label={`Hubungan ${o.nama_lengkap}`} value={o.hubungan} onChange={(e) => ubahEntri(o.id_orang_tua, { hubungan: e.target.value })}>
                        {HUBUNGAN_ORTU.map((h) => <option key={h} value={h}>{h}</option>)}
                      </CFormSelect>
                    ) : o.hubungan}
                  </td>
                  <td>{o.no_hp}</td>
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
      )}
      {picker && (
        <PilihOrangTuaModal
          sudah={new Set((edit ?? []).map((e) => e.id_orang_tua))}
          onPilih={(o) =>
            setEdit((d) => (d && !d.some((e) => e.id_orang_tua === o.id) ? [...d, { id_orang_tua: o.id, nama_lengkap: o.nama_lengkap, no_hp: o.no_hp, hubungan: o.hubungan, is_wali_utama: d.length === 0 }] : d))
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
  const hasil = useQuery({ queryKey: [host.jenjang ?? 'YAYASAN', 'orang-tua', 'picker', tunda], queryFn: () => ambil<OrangTua[]>('/orang-tua', { params: { search: tunda || undefined, limit: 10 } }) });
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

/** Tab ringkasan (kehadiran, tagihan). SEMENTARA: bentuk baris menunggu modul absensi dan keuangan (F2-xx, F3-xx). */
function RekapTab(p: { judul: string; path: string; idSiswa: string; kolom: string[] }) {
  const q = useQuery({ queryKey: [host.jenjang ?? 'YAYASAN', 'siswa', p.path, p.idSiswa], queryFn: () => ambil<Record<string, string | number>[]>(p.path, { params: { id_siswa: p.idSiswa } }) });
  const baris = q.data?.data ?? [];
  return (
    <PanelCard judul={p.judul}>
      {q.isError ? (
        <p className="text-danger mb-0">{pesanGalat(q.error)}</p>
      ) : (
        <CTable small bordered className="table-aksen mb-0">
          <thead><tr>{p.kolom.map((k) => <th key={k}>{k}</th>)}</tr></thead>
          <tbody>
            {baris.length === 0 ? (
              <tr><td colSpan={p.kolom.length} className="text-center text-body-secondary">Tidak ada data yang ditampilkan</td></tr>
            ) : (
              baris.map((b, i) => (
                // Baris ringkasan tanpa id dari server: indeks aman karena daftar hanya dibaca.
                <tr key={i}>{p.kolom.map((k) => <td key={k}>{b[k.toLowerCase()] ?? '-'}</td>)}</tr>
              ))
            )}
          </tbody>
        </CTable>
      )}
    </PanelCard>
  );
}

// Satu halaman, tiga route (HALAMAN memetakan kode → komponen tanpa props).
export const SiswaBaruPage = () => <SiswaFormDetailPage mode="baru" />;
export const SiswaDetailPage = () => <SiswaFormDetailPage mode="detail" />;
export const SiswaUbahPage = () => <SiswaFormDetailPage mode="ubah" />;
