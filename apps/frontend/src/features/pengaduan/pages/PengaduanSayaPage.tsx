import {
  CAlert,
  CBadge,
  CButton,
  CCol,
  CFormCheck,
  CFormFeedback,
  CFormInput,
  CFormLabel,
  CFormSelect,
  CFormTextarea,
  CModal,
  CModalBody,
  CModalFooter,
  CModalHeader,
  CModalTitle,
  CRow,
  CSpinner,
} from '@coreui/react';
import type { ApiFieldError, PengaduanItem } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { buatPengaduan, daftarPengaduanSaya } from '../api';
import { DetailPengaduanModal, kunciPengaduan } from '../components/DetailPengaduanModal';
import {
  FORM_PENGADUAN_AWAL,
  keBodyPengaduan,
  labelJenis,
  LABEL_PRIORITAS,
  LABEL_STATUS,
  LABEL_TUJUAN,
  MAKS_ISI,
  MAKS_SUBJEK,
  PILIHAN_JENIS,
  PILIHAN_PRIORITAS,
  PILIHAN_TUJUAN,
  validasiFormPengaduan,
  WARNA_PRIORITAS,
  WARNA_STATUS,
  type FormPengaduanNilai,
} from '../pengaduan';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * SO-06 · Pengaduan Saya (R12 / N8). Siswa mengirim pengaduan ke Guru BK, admin sekolah, atau yayasan (boleh anonim) dan
 * memantau tanggapannya. Hanya balasan yang tampil; catatan internal penangan disaring server.
 */
export function PengaduanSayaPage() {
  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [formTerbuka, setFormTerbuka] = useState(false);
  const [dibuka, setDibuka] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const query = useQuery({
    queryKey: [...kunciPengaduan(), 'saya', { halaman, batas, q: cariTunda }],
    queryFn: () => daftarPengaduanSaya({ page: halaman, limit: batas, ...(cariTunda ? { q: cariTunda } : {}) }),
  });

  const kolom: Kolom<PengaduanItem>[] = [
    {
      judul: 'Subjek',
      sel: (p) => (
        <div>
          <button type="button" className="btn btn-link p-0 text-start fw-medium" onClick={() => setDibuka(p.id)}>
            {p.subjek}
          </button>
          <small className="text-body-secondary d-block">
            {labelJenis(p.jenis_pengaduan)} · ke {LABEL_TUJUAN[p.tujuan_pengaduan]}
            {p.is_anonim ? ' · anonim' : ''}
          </small>
        </div>
      ),
    },
    { judul: 'Prioritas', lebar: '7rem', sel: (p) => <CBadge color={WARNA_PRIORITAS[p.prioritas]}>{LABEL_PRIORITAS[p.prioritas]}</CBadge> },
    { judul: 'Status', lebar: '8rem', sel: (p) => <CBadge color={WARNA_STATUS[p.status]}>{LABEL_STATUS[p.status]}</CBadge> },
    { judul: 'Tanggapan', lebar: '7rem', rata: 'tengah', sel: (p) => p.jumlah_respon },
    { judul: 'Dikirim', lebar: '9rem', sel: (p) => tanggalIndonesia(p.created_at) },
  ];

  return (
    <>
      <PanelCard
        judul="Pengaduan Saya"
        aksi={
          <CButton size="sm" color="primary" onClick={() => setFormTerbuka(true)}>
            + Kirim Pengaduan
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
            cari={cari}
            loading={query.isFetching}
            placeholderCari="Subjek atau isi pengaduan"
            kunci={(p) => p.id}
            onHalaman={setHalaman}
            onBatas={(n) => {
              setBatas(n);
              setHalaman(1);
            }}
            onCari={(q) => {
              setCari(q);
              setHalaman(1);
            }}
          />
        )}
      </PanelCard>

      {formTerbuka && (
        <ModalKirimPengaduan
          onTutup={() => setFormTerbuka(false)}
          onTerkirim={(id) => {
            setFormTerbuka(false);
            setDibuka(id);
          }}
        />
      )}
      {dibuka && <DetailPengaduanModal key={dibuka} id={dibuka} roles={[]} onTutup={() => setDibuka(null)} />}
    </>
  );
}

const FIELD_FORM = new Set(['jenis_pengaduan', 'tujuan_pengaduan', 'subjek', 'isi_pengaduan', 'prioritas', 'is_anonim']);

function ModalKirimPengaduan(p: { onTutup: () => void; onTerkirim: (id: string) => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const [nilai, setNilai] = useState<FormPengaduanNilai>(FORM_PENGADUAN_AWAL);
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);

  const kirim = useMutation({
    mutationFn: () => buatPengaduan(keBodyPengaduan(nilai)),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciPengaduan() });
      dialog.sukses(res.message || 'Pengaduan terkirim');
      p.onTerkirim(res.data.id);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const pesan = (field: string) => galat?.find((e) => e.field === field)?.message;
  const galatLain = (galat ?? []).filter((e) => !FIELD_FORM.has(e.field));

  function kirimForm() {
    const hasil = validasiFormPengaduan(nilai);
    setGalat(hasil.length ? hasil : null);
    if (hasil.length === 0) kirim.mutate();
  }

  return (
    <CModal visible size="lg" backdrop="static" onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>Kirim Pengaduan</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {galatLain.length > 0 && (
          <CAlert color="danger" className="py-2">
            {galatLain.map((e) => (
              <div key={`${e.field}-${e.message}`}>{e.message}</div>
            ))}
          </CAlert>
        )}

        <CRow className="mb-3">
          <CFormLabel htmlFor="adu-jenis" className="col-sm-3 col-form-label">
            Jenis
          </CFormLabel>
          <CCol sm={4}>
            <CFormSelect id="adu-jenis" value={nilai.jenis_pengaduan} onChange={(e) => setNilai((s) => ({ ...s, jenis_pengaduan: e.target.value }))}>
              {PILIHAN_JENIS.map((j) => (
                <option key={j.value} value={j.value}>
                  {j.label}
                </option>
              ))}
            </CFormSelect>
          </CCol>
          <CFormLabel htmlFor="adu-prioritas-form" className="col-sm-2 col-form-label">
            Prioritas
          </CFormLabel>
          <CCol sm={3}>
            <CFormSelect
              id="adu-prioritas-form"
              value={nilai.prioritas}
              onChange={(e) => setNilai((s) => ({ ...s, prioritas: e.target.value as FormPengaduanNilai['prioritas'] }))}
            >
              {PILIHAN_PRIORITAS.map((j) => (
                <option key={j.value} value={j.value}>
                  {j.label}
                </option>
              ))}
            </CFormSelect>
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="adu-tujuan-form" className="col-sm-3 col-form-label">
            Ditujukan ke
          </CFormLabel>
          <CCol sm={9}>
            <CFormSelect
              id="adu-tujuan-form"
              value={nilai.tujuan_pengaduan}
              onChange={(e) => setNilai((s) => ({ ...s, tujuan_pengaduan: e.target.value as FormPengaduanNilai['tujuan_pengaduan'] }))}
            >
              {PILIHAN_TUJUAN.map((j) => (
                <option key={j.value} value={j.value}>
                  {j.label}
                </option>
              ))}
            </CFormSelect>
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="adu-subjek" className="col-sm-3 col-form-label">
            Subjek <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="adu-subjek"
              maxLength={MAKS_SUBJEK}
              value={nilai.subjek}
              invalid={pesan('subjek') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, subjek: e.target.value }))}
            />
            {pesan('subjek') && <CFormFeedback invalid className="d-block">{pesan('subjek')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="adu-isi" className="col-sm-3 col-form-label">
            Isi pengaduan <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormTextarea
              id="adu-isi"
              rows={6}
              maxLength={MAKS_ISI}
              value={nilai.isi_pengaduan}
              invalid={pesan('isi_pengaduan') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, isi_pengaduan: e.target.value }))}
            />
            {pesan('isi_pengaduan') && <CFormFeedback invalid className="d-block">{pesan('isi_pengaduan')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow>
          <CCol sm={{ span: 9, offset: 3 }}>
            <CFormCheck
              id="adu-anonim"
              label="Kirim sebagai anonim (identitas saya tidak ditampilkan kepada penangan)"
              checked={nilai.is_anonim}
              onChange={(e) => setNilai((s) => ({ ...s, is_anonim: e.target.checked }))}
            />
          </CCol>
        </CRow>
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup} disabled={kirim.isPending}>
          Batal
        </CButton>
        <CButton color="primary" onClick={kirimForm} disabled={kirim.isPending}>
          {kirim.isPending ? <CSpinner size="sm" /> : 'Kirim'}
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
