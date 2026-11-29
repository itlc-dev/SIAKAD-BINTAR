import {
  CAlert,
  CBadge,
  CButton,
  CFormFeedback,
  CFormInput,
  CFormSelect,
  CFormTextarea,
  CModal,
  CModalBody,
  CModalFooter,
  CModalHeader,
  CModalTitle,
  CNav,
  CNavItem,
  CNavLink,
  CSpinner,
  CTable,
} from '@coreui/react';
import type { ApiFieldError, BerkasPpdb, HasilSeleksi, PendaftarPpdbDetail, StatusVerifikasiBerkas } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { bacaNikPendaftar, detailPendaftar, finalisasiPendaftar, simpanSeleksi, verifikasiBerkas } from '../api';
import {
  bolehFinalisasi,
  keBodySeleksi,
  LABEL_HASIL,
  LABEL_STATUS_PENDAFTARAN,
  LABEL_VERIFIKASI,
  masihDiproses,
  PILIHAN_HASIL,
  PILIHAN_VERIFIKASI,
  validasiFinalisasi,
  validasiSeleksi,
  validasiVerifikasiBerkas,
  WARNA_STATUS_PENDAFTARAN,
  WARNA_VERIFIKASI,
} from '../ppdb';
import { kunciPpdb } from './kunci';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');
type Tab = 'biodata' | 'berkas' | 'seleksi' | 'finalisasi';

/**
 * Detail pendaftar (ADM-36): biodata (NIK tersamar, dibuka dengan tombol dan tercatat di audit), verifikasi berkas, seleksi,
 * dan finalisasi menjadi siswa. Aksi tulis mengikuti status pendaftar; penolakan sebenarnya (kuota, status) tetap di server.
 */
export function DetailPendaftarModal(p: { id: string; onTutup: () => void }) {
  const [tab, setTab] = useState<Tab>('biodata');
  const query = useQuery({ queryKey: [...kunciPpdb(), 'detail', p.id], queryFn: () => detailPendaftar(p.id) });
  const d = query.data?.data;

  return (
    <CModal visible size="lg" scrollable onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{d ? d.nama_lengkap : 'Detail Pendaftar'}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {query.isPending && (
          <div className="text-center py-4">
            <CSpinner size="sm" />
          </div>
        )}
        {query.isError && <CAlert color="danger">{pesanGalat(query.error)}</CAlert>}
        {d && (
          <>
            <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
              <strong>{d.no_pendaftaran}</strong>
              <CBadge color={WARNA_STATUS_PENDAFTARAN[d.status_pendaftaran]}>{LABEL_STATUS_PENDAFTARAN[d.status_pendaftaran]}</CBadge>
            </div>
            <CNav variant="tabs" className="mb-3">
              {(['biodata', 'berkas', 'seleksi', 'finalisasi'] as const).map((t) => (
                <CNavItem key={t}>
                  <CNavLink href="#" active={tab === t} onClick={(e) => { e.preventDefault(); setTab(t); }}>
                    {t === 'biodata' ? 'Biodata' : t === 'berkas' ? 'Berkas' : t === 'seleksi' ? 'Seleksi' : 'Finalisasi'}
                  </CNavLink>
                </CNavItem>
              ))}
            </CNav>
            {tab === 'biodata' && <TabBiodata d={d} />}
            {tab === 'berkas' && <TabBerkas d={d} />}
            {tab === 'seleksi' && <TabSeleksi d={d} />}
            {tab === 'finalisasi' && <TabFinalisasi d={d} />}
          </>
        )}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup}>
          Tutup
        </CButton>
      </CModalFooter>
    </CModal>
  );
}

function TabBiodata({ d }: { d: PendaftarPpdbDetail }) {
  const dialog = useDialog();
  const [nik, setNik] = useState<string | null>(null);
  const buka = useMutation({
    mutationFn: () => bacaNikPendaftar(d.id),
    onSuccess: (res) => setNik(res.data.nik),
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });
  const baris: [string, string][] = [
    ['NISN', d.nisn ?? '-'],
    ['Tempat, tanggal lahir', `${d.tempat_lahir ?? '-'}, ${d.tanggal_lahir ? tanggalIndonesia(d.tanggal_lahir) : '-'}`],
    ['Jenis kelamin', d.jenis_kelamin === 'L' ? 'Laki-laki' : d.jenis_kelamin === 'P' ? 'Perempuan' : '-'],
    ['Agama', d.agama ?? '-'],
    ['Alamat', d.alamat ?? '-'],
    ['Asal sekolah', d.asal_sekolah ?? '-'],
    ['Ayah', [d.nama_ayah, d.pekerjaan_ayah].filter(Boolean).join(' · ') || '-'],
    ['Ibu', [d.nama_ibu, d.pekerjaan_ibu].filter(Boolean).join(' · ') || '-'],
    ['No. HP orang tua', d.no_hp_ortu ?? '-'],
    ['Mendaftar', tanggalIndonesia(d.created_at)],
  ];
  return (
    <dl className="row mb-0">
      <dt className="col-sm-4 fw-normal text-body-secondary">NIK</dt>
      <dd className="col-sm-8">
        {nik ?? d.nik_tersamar ?? '-'}{' '}
        {nik === null && d.nik_tersamar && (
          <CButton size="sm" color="secondary" variant="outline" disabled={buka.isPending} onClick={() => buka.mutate()}>
            Tampilkan
          </CButton>
        )}
        {nik !== null && <small className="text-body-secondary d-block">Pembukaan NIK tercatat di audit.</small>}
      </dd>
      {baris.map(([k, v]) => (
        <div key={k} className="d-contents">
          <dt className="col-sm-4 fw-normal text-body-secondary">{k}</dt>
          <dd className="col-sm-8" style={{ whiteSpace: 'pre-wrap' }}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function TabBerkas({ d }: { d: PendaftarPpdbDetail }) {
  if (d.persyaratan.length === 0 && d.berkas.length === 0) return <p className="text-body-secondary mb-0">Periode ini tidak meminta berkas.</p>;
  const peta = new Map(d.berkas.map((b) => [b.jenis_berkas, b]));
  return (
    <CTable small responsive className="align-middle mb-0">
      <thead>
        <tr>
          <th>Berkas</th>
          <th>File</th>
          <th>Status</th>
          <th style={{ minWidth: '15rem' }}>Verifikasi</th>
        </tr>
      </thead>
      <tbody>
        {d.persyaratan.map((s) => {
          const b = peta.get(s.jenis_berkas);
          return (
            <tr key={s.jenis_berkas}>
              <td>
                {s.nama} {s.wajib && <span className="text-danger">*</span>}
              </td>
              <td>{b ? <small>{b.nama_file}</small> : <small className="text-body-secondary">Belum diunggah</small>}</td>
              <td>{b ? <CBadge color={WARNA_VERIFIKASI[b.status_verifikasi]}>{LABEL_VERIFIKASI[b.status_verifikasi]}</CBadge> : '-'}</td>
              <td>{b ? <FormVerifikasi b={b} aktif={masihDiproses(d.status_pendaftaran)} /> : null}</td>
            </tr>
          );
        })}
      </tbody>
    </CTable>
  );
}

function FormVerifikasi({ b, aktif }: { b: BerkasPpdb; aktif: boolean }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const [status, setStatus] = useState<StatusVerifikasiBerkas>(b.status_verifikasi);
  const [catatan, setCatatan] = useState(b.catatan_verifikasi ?? '');
  const [galat, setGalat] = useState<string | null>(null);
  const simpan = useMutation({
    mutationFn: () => verifikasiBerkas(b.id, { status_verifikasi: status, ...(catatan.trim() ? { catatan_verifikasi: catatan.trim() } : {}) }),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciPpdb() });
      dialog.sukses(res.message || 'Verifikasi tersimpan');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });
  if (!aktif) return b.catatan_verifikasi ? <small className="text-body-secondary">{b.catatan_verifikasi}</small> : null;
  const berubah = status !== b.status_verifikasi || catatan.trim() !== (b.catatan_verifikasi ?? '');
  return (
    <div className="d-flex flex-column gap-1">
      <div className="d-flex gap-1">
        <CFormSelect size="sm" aria-label="Status verifikasi" value={status} onChange={(e) => setStatus(e.target.value as StatusVerifikasiBerkas)}>
          {PILIHAN_VERIFIKASI.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </CFormSelect>
        <CButton
          size="sm"
          color="primary"
          disabled={!berubah || simpan.isPending}
          onClick={() => {
            const g = validasiVerifikasiBerkas(status, catatan);
            setGalat(g);
            if (!g) simpan.mutate();
          }}
        >
          Simpan
        </CButton>
      </div>
      <CFormInput size="sm" aria-label="Catatan verifikasi" placeholder={status === 'DITOLAK' ? 'Catatan (wajib bila ditolak)' : 'Catatan (opsional)'} maxLength={255} value={catatan} invalid={galat !== null} onChange={(e) => setCatatan(e.target.value)} />
      {galat && <CFormFeedback invalid className="d-block">{galat}</CFormFeedback>}
    </div>
  );
}

function TabSeleksi({ d }: { d: PendaftarPpdbDetail }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const terakhir = d.seleksi[0];
  const [hasil, setHasil] = useState<HasilSeleksi>(terakhir?.hasil ?? 'DITERIMA');
  const [nilai, setNilai] = useState(terakhir?.nilai_seleksi != null ? String(terakhir.nilai_seleksi) : '');
  const [catatan, setCatatan] = useState('');
  const [galat, setGalat] = useState<ApiFieldError[]>([]);
  const simpan = useMutation({
    mutationFn: () => simpanSeleksi(d.id, keBodySeleksi(nilai, hasil, catatan)),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciPpdb() });
      setCatatan('');
      dialog.sukses(res.message || 'Hasil seleksi disimpan');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });
  const pesan = (f: string) => galat.find((e) => e.field === f)?.message;
  const aktif = masihDiproses(d.status_pendaftaran);
  return (
    <>
      {d.seleksi.length > 0 && (
        <ul className="list-unstyled small mb-3">
          {d.seleksi.map((s) => (
            <li key={s.id} className="border-start border-3 ps-2 mb-2">
              <strong>{LABEL_HASIL[s.hasil]}</strong>
              {s.nilai_seleksi != null ? ` · nilai ${s.nilai_seleksi}` : ''} · {tanggalIndonesia(s.created_at)}
              {s.catatan && <div className="text-body-secondary">{s.catatan}</div>}
            </li>
          ))}
        </ul>
      )}
      {!aktif ? (
        <CAlert color="secondary" className="py-2 small mb-0">
          Pendaftar berstatus {LABEL_STATUS_PENDAFTARAN[d.status_pendaftaran].toLowerCase()}; hasil seleksi tidak dapat diubah lagi dari sini.
        </CAlert>
      ) : (
        <div className="d-flex flex-column gap-2" style={{ maxWidth: '28rem' }}>
          <CFormSelect aria-label="Hasil seleksi" value={hasil} onChange={(e) => setHasil(e.target.value as HasilSeleksi)}>
            {PILIHAN_HASIL.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </CFormSelect>
          <CFormInput aria-label="Nilai seleksi" inputMode="decimal" placeholder="Nilai seleksi 0–100 (opsional)" value={nilai} invalid={pesan('nilai_seleksi') !== undefined} onChange={(e) => setNilai(e.target.value)} />
          {pesan('nilai_seleksi') && <CFormFeedback invalid className="d-block">{pesan('nilai_seleksi')}</CFormFeedback>}
          <CFormTextarea aria-label="Catatan seleksi" rows={2} maxLength={1000} placeholder="Catatan (opsional)" value={catatan} invalid={pesan('catatan') !== undefined} onChange={(e) => setCatatan(e.target.value)} />
          {hasil === 'DITERIMA' && <small className="text-body-secondary">Kuota periode dicek server; bila penuh, penerimaan ditolak dengan pesan.</small>}
          <div>
            <CButton
              color="primary"
              disabled={simpan.isPending}
              onClick={() => {
                const g = validasiSeleksi(nilai, catatan);
                setGalat(g);
                if (g.length === 0) simpan.mutate();
              }}
            >
              {simpan.isPending ? <CSpinner size="sm" /> : 'Simpan Hasil'}
            </CButton>
          </div>
        </div>
      )}
    </>
  );
}

function TabFinalisasi({ d }: { d: PendaftarPpdbDetail }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const [nis, setNis] = useState('');
  const [nisn, setNisn] = useState(d.nisn ?? '');
  const [galat, setGalat] = useState<ApiFieldError[]>([]);
  const [selesai, setSelesai] = useState<{ nis: string } | null>(null);
  const final = useMutation({
    mutationFn: () => finalisasiPendaftar(d.id, { nis: nis.trim(), ...(nisn.trim() ? { nisn: nisn.trim() } : {}) }),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciPpdb() });
      await qc.invalidateQueries({ queryKey: [...kunciPpdb().slice(0, 1), 'siswa'] });
      setSelesai({ nis: res.data.nis });
      dialog.sukses(res.message || 'Pendaftar dijadikan siswa');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });
  const pesan = (f: string) => galat.find((e) => e.field === f)?.message;

  if (selesai || d.status_pendaftaran === 'DAFTAR_ULANG') {
    return (
      <CAlert color="success" className="mb-0">
        Pendaftar sudah menjadi siswa{selesai ? ` (NIS ${selesai.nis})` : ''}. <Link to="/admin/siswa">Lihat di daftar siswa</Link>.
      </CAlert>
    );
  }
  if (!bolehFinalisasi(d.status_pendaftaran)) {
    return (
      <CAlert color="secondary" className="mb-0">
        Finalisasi hanya untuk pendaftar berstatus <strong>Diterima</strong>. Status saat ini: {LABEL_STATUS_PENDAFTARAN[d.status_pendaftaran].toLowerCase()}.
      </CAlert>
    );
  }
  return (
    <div className="d-flex flex-column gap-2" style={{ maxWidth: '28rem' }}>
      <p className="mb-1">Akan dibuat akun, data siswa, dan data orang tua di jenjang ini. Hanya dapat dilakukan sekali.</p>
      <CFormInput aria-label="NIS" placeholder="NIS siswa (wajib)" maxLength={20} value={nis} invalid={pesan('nis') !== undefined} onChange={(e) => setNis(e.target.value)} />
      {pesan('nis') && <CFormFeedback invalid className="d-block">{pesan('nis')}</CFormFeedback>}
      <CFormInput aria-label="NISN" placeholder="NISN (10 digit; kosongkan bila sama dengan pendaftaran)" maxLength={10} value={nisn} invalid={pesan('nisn') !== undefined} onChange={(e) => setNisn(e.target.value.replace(/\D/g, ''))} />
      {pesan('nisn') && <CFormFeedback invalid className="d-block">{pesan('nisn')}</CFormFeedback>}
      <div>
        <CButton
          color="success"
          disabled={final.isPending}
          onClick={async () => {
            const g = validasiFinalisasi(nis, nisn);
            setGalat(g);
            if (g.length) return;
            const ya = await dialog.konfirmasi({ pesan: `Jadikan ${d.nama_lengkap} siswa dengan NIS ${nis.trim()}? Akun, data siswa, dan data orang tua akan dibuat dan tidak dapat diulang.`, tombol: 'Ya, Jadikan Siswa' });
            if (ya) final.mutate();
          }}
        >
          {final.isPending ? <CSpinner size="sm" /> : 'Jadikan Siswa'}
        </CButton>
      </div>
    </div>
  );
}
