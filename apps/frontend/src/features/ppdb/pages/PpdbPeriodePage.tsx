import {
  CAlert,
  CBadge,
  CButton,
  CCol,
  CFormCheck,
  CFormFeedback,
  CFormInput,
  CFormLabel,
  CModal,
  CModalBody,
  CModalFooter,
  CModalHeader,
  CModalTitle,
  CRow,
  CSpinner,
} from '@coreui/react';
import type { ApiFieldError, PeriodePpdb, PersyaratanPpdb, StatusPeriodePpdb } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { buatPeriode, daftarPeriode, ubahPeriode } from '../api';
import { kunciPpdb } from '../components/kunci';
import {
  aksiStatusPeriode,
  FORM_PERIODE_AWAL,
  keBodyPeriode,
  kodeBerkas,
  LABEL_STATUS_PERIODE,
  SARAN_PERSYARATAN,
  validasiPeriode,
  WARNA_STATUS_PERIODE,
  type FormPeriodeNilai,
} from '../ppdb';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/** ADM-35 · Periode PPDB. Admin unit membuat periode, mengatur persyaratan berkas, lalu membuka atau menutup pendaftaran. */
export function PpdbPeriodePage() {
  const dialog = useDialog();
  const qc = useQueryClient();
  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [form, setForm] = useState<{ periode?: PeriodePpdb } | null>(null);

  const query = useQuery({ queryKey: [...kunciPpdb(), 'periode', { halaman, batas }], queryFn: () => daftarPeriode({ page: halaman, limit: batas }) });

  const statusMut = useMutation({
    mutationFn: (v: { id: string; ke: StatusPeriodePpdb }) => ubahPeriode(v.id, { status: v.ke }),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciPpdb() });
      dialog.sukses(res.message || 'Status periode diperbarui');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  async function ubahStatus(p: PeriodePpdb, ke: StatusPeriodePpdb, konfirmasi: string) {
    if (await dialog.konfirmasi({ pesan: konfirmasi, tombol: 'Ya, Lanjutkan' })) statusMut.mutate({ id: p.id, ke });
  }

  const kolom: Kolom<PeriodePpdb>[] = [
    {
      judul: 'Periode',
      sel: (p) => (
        <div>
          <div className="fw-medium">{p.nama_periode}</div>
          <small className="text-body-secondary">TA {p.tahun_ajaran}</small>
        </div>
      ),
    },
    { judul: 'Tanggal', lebar: '15rem', sel: (p) => `${tanggalIndonesia(p.tgl_buka)} – ${tanggalIndonesia(p.tgl_tutup)}` },
    { judul: 'Pendaftar', lebar: '7rem', rata: 'tengah', sel: (p) => p.jumlah_pendaftar },
    { judul: 'Diterima / Kuota', lebar: '9rem', rata: 'tengah', sel: (p) => `${p.jumlah_diterima} / ${p.kuota}` },
    { judul: 'Status', lebar: '8rem', sel: (p) => <CBadge color={WARNA_STATUS_PERIODE[p.status]}>{LABEL_STATUS_PERIODE[p.status]}</CBadge> },
    {
      judul: 'Aksi',
      lebar: '17rem',
      sel: (p) => (
        <span className="d-inline-flex flex-wrap gap-1">
          {p.status !== 'SELESAI' && (
            <CButton size="sm" color="warning" variant="outline" onClick={() => setForm({ periode: p })}>
              Ubah
            </CButton>
          )}
          {aksiStatusPeriode(p.status).map((a) => (
            <CButton key={a.ke} size="sm" color={a.ke === 'DIBUKA' ? 'success' : 'secondary'} variant="outline" disabled={statusMut.isPending} onClick={() => void ubahStatus(p, a.ke, a.konfirmasi)}>
              {a.label}
            </CButton>
          ))}
        </span>
      ),
    },
  ];

  return (
    <>
      <PanelCard
        judul="Periode PPDB"
        aksi={
          <CButton size="sm" color="primary" onClick={() => setForm({})}>
            + Buat Periode
          </CButton>
        }
      >
        {query.isError ? (
          <div className="text-center py-4">
            <p className="text-danger">{pesanGalat(query.error)}</p>
            <CButton size="sm" color="primary" onClick={() => void query.refetch()}>
              Coba Lagi
            </CButton>
          </div>
        ) : (
          <DataTable
            kolom={kolom}
            baris={query.data?.data ?? []}
            total={query.data?.meta?.total ?? 0}
            halaman={halaman}
            batas={batas}
            cari=""
            tanpaCari
            loading={query.isFetching}
            kunci={(p) => p.id}
            onHalaman={setHalaman}
            onBatas={(n) => {
              setBatas(n);
              setHalaman(1);
            }}
            onCari={() => undefined}
          />
        )}
      </PanelCard>
      {form && <ModalPeriode key={form.periode?.id ?? 'baru'} {...(form.periode ? { periode: form.periode } : {})} onTutup={() => setForm(null)} />}
    </>
  );
}

const FIELD_FORM = new Set(['tahun_ajaran', 'nama_periode', 'tgl_buka', 'tgl_tutup', 'kuota', 'persyaratan']);

function ModalPeriode(p: { periode?: PeriodePpdb; onTutup: () => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const mode = p.periode ? 'ubah' : 'tambah';
  const [nilai, setNilai] = useState<FormPeriodeNilai>(() =>
    p.periode
      ? { tahun_ajaran: p.periode.tahun_ajaran, nama_periode: p.periode.nama_periode, tgl_buka: p.periode.tgl_buka, tgl_tutup: p.periode.tgl_tutup, kuota: String(p.periode.kuota), persyaratan: p.periode.persyaratan }
      : { ...FORM_PERIODE_AWAL, persyaratan: SARAN_PERSYARATAN },
  );
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);
  const ubah = (s: Partial<FormPeriodeNilai>) => setNilai((n) => ({ ...n, ...s }));

  const simpan = useMutation({
    mutationFn: () => (p.periode ? ubahPeriode(p.periode.id, keBodyPeriode(nilai)) : buatPeriode(keBodyPeriode(nilai))),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciPpdb() });
      p.onTutup();
      dialog.sukses(res.message || 'Periode tersimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const pesan = (f: string) => galat?.find((e) => e.field === f)?.message;
  const galatLain = (galat ?? []).filter((e) => !FIELD_FORM.has(e.field));
  const ubahSyarat = (i: number, s: Partial<PersyaratanPpdb>) => ubah({ persyaratan: nilai.persyaratan.map((x, j) => (j === i ? { ...x, ...s } : x)) });

  function kirim() {
    const g = validasiPeriode(nilai);
    setGalat(g.length ? g : null);
    if (g.length === 0) simpan.mutate();
  }

  const baris = (id: string, label: string, kontrol: React.ReactNode, f: string, lebar = 9) => (
    <CRow className="mb-3">
      <CFormLabel htmlFor={id} className="col-sm-3 col-form-label">
        {label}
      </CFormLabel>
      <CCol sm={lebar}>
        {kontrol}
        {pesan(f) && <CFormFeedback invalid className="d-block">{pesan(f)}</CFormFeedback>}
      </CCol>
    </CRow>
  );

  return (
    <CModal visible size="lg" backdrop="static" scrollable onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{mode === 'tambah' ? 'Buat Periode PPDB' : 'Ubah Periode PPDB'}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {galatLain.length > 0 && (
          <CAlert color="danger" className="py-2">
            {galatLain.map((e) => (
              <div key={`${e.field}-${e.message}`}>{e.message}</div>
            ))}
          </CAlert>
        )}
        {baris('pp-nama', 'Nama periode', <CFormInput id="pp-nama" maxLength={100} placeholder="Mis. Gelombang 1" value={nilai.nama_periode} invalid={pesan('nama_periode') !== undefined} onChange={(e) => ubah({ nama_periode: e.target.value })} />, 'nama_periode')}
        {baris('pp-ta', 'Tahun ajaran', <CFormInput id="pp-ta" maxLength={9} placeholder="2027/2028" value={nilai.tahun_ajaran} invalid={pesan('tahun_ajaran') !== undefined} onChange={(e) => ubah({ tahun_ajaran: e.target.value })} />, 'tahun_ajaran', 4)}
        {baris('pp-buka', 'Tanggal buka', <CFormInput id="pp-buka" type="date" value={nilai.tgl_buka} invalid={pesan('tgl_buka') !== undefined} onChange={(e) => ubah({ tgl_buka: e.target.value })} />, 'tgl_buka', 4)}
        {baris('pp-tutup', 'Tanggal tutup', <CFormInput id="pp-tutup" type="date" min={nilai.tgl_buka || undefined} value={nilai.tgl_tutup} invalid={pesan('tgl_tutup') !== undefined} onChange={(e) => ubah({ tgl_tutup: e.target.value })} />, 'tgl_tutup', 4)}
        {baris('pp-kuota', 'Kuota', <CFormInput id="pp-kuota" inputMode="numeric" value={nilai.kuota} invalid={pesan('kuota') !== undefined} onChange={(e) => ubah({ kuota: e.target.value.replace(/\D/g, '') })} />, 'kuota', 4)}

        <h6 className="mt-4">Persyaratan berkas</h6>
        {pesan('persyaratan') && <div className="text-danger small mb-2">{pesan('persyaratan')}</div>}
        {nilai.persyaratan.length === 0 && <p className="text-body-secondary small">Belum ada persyaratan. Pendaftar tidak diminta mengunggah berkas.</p>}
        {nilai.persyaratan.map((s, i) => (
          <div key={i} className="d-flex flex-wrap align-items-center gap-2 mb-2">
            <CFormInput size="sm" style={{ width: '14rem' }} aria-label={`Nama berkas ${i + 1}`} placeholder="Nama berkas" maxLength={100} value={s.nama} onChange={(e) => ubahSyarat(i, { nama: e.target.value, ...(s.jenis_berkas === '' || s.jenis_berkas === kodeBerkas(s.nama) ? { jenis_berkas: kodeBerkas(e.target.value) } : {}) })} />
            <CFormInput size="sm" style={{ width: '12rem' }} aria-label={`Kode berkas ${i + 1}`} placeholder="KODE_BERKAS" maxLength={30} value={s.jenis_berkas} onChange={(e) => ubahSyarat(i, { jenis_berkas: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })} />
            <CFormCheck id={`pp-wajib-${i}`} label="Wajib" checked={s.wajib} onChange={(e) => ubahSyarat(i, { wajib: e.target.checked })} />
            <CButton size="sm" color="danger" variant="outline" aria-label={`Hapus berkas ${i + 1}`} onClick={() => ubah({ persyaratan: nilai.persyaratan.filter((_, j) => j !== i) })}>
              Hapus
            </CButton>
          </div>
        ))}
        <CButton size="sm" color="secondary" variant="outline" disabled={nilai.persyaratan.length >= 20} onClick={() => ubah({ persyaratan: [...nilai.persyaratan, { jenis_berkas: '', nama: '', wajib: false }] })}>
          + Tambah berkas
        </CButton>
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup} disabled={simpan.isPending}>
          Batal
        </CButton>
        <CButton color="primary" onClick={kirim} disabled={simpan.isPending}>
          {simpan.isPending ? <CSpinner size="sm" /> : 'Simpan'}
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
