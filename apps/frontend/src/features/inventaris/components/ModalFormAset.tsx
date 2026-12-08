import {
  CAlert,
  CButton,
  CCol,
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
import type { ApiFieldError, Aset, AsetKategoriRingkas, Ruangan } from '@siakad/shared-types';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { buatAset, ubahAset } from '../api';
import {
  dariAsetKeForm,
  FORM_ASET_AWAL,
  keBodyCreateAset,
  keBodyUpdateAset,
  SARAN_KONDISI_ASET,
  SARAN_STATUS_ASET,
  SARAN_SUMBER_DANA,
  validasiFormAset,
  type FormAsetNilai,
} from '../aset-form';

const FIELD_FORM = new Set([
  'kode_aset',
  'nama_aset',
  'id_kategori',
  'id_ruangan',
  'merk',
  'tahun_perolehan',
  'harga_perolehan',
  'sumber_dana',
  'kondisi',
  'status',
  'catatan',
]);

const pesanGalat = (err: unknown): string =>
  err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server';

export interface ModalFormAsetProps {
  mode: 'tambah' | 'ubah';
  aset?: Aset;
  kategori: AsetKategoriRingkas[];
  ruangan: Ruangan[];
  onTutup: () => void;
}

export function ModalFormAset({ mode, aset, kategori, ruangan, onTutup }: ModalFormAsetProps) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();

  const [nilai, setNilai] = useState<FormAsetNilai>(() => (aset ? dariAsetKeForm(aset) : FORM_ASET_AWAL));
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);

  const simpan = useMutation({
    mutationFn: () => {
      if (mode === 'tambah') return buatAset(keBodyCreateAset(nilai));
      return ubahAset(aset?.id ?? '', keBodyUpdateAset(nilai));
    },
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'inventaris-aset'] });
      onTutup();
      dialog.sukses(res.message || 'Data aset berhasil disimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const pesan = (field: string) => galat?.find((e) => e.field === field)?.message;
  const galatLain = (galat ?? []).filter((e) => !FIELD_FORM.has(e.field));

  function kirimForm() {
    const hasil = validasiFormAset(nilai);
    setGalat(hasil.length ? hasil : null);
    if (hasil.length === 0) simpan.mutate();
  }

  return (
    <CModal visible size="lg" backdrop="static" onClose={onTutup}>
      <CModalHeader>
        <CModalTitle>{mode === 'tambah' ? 'Tambah Aset' : 'Ubah Data Aset'}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {kategori.length === 0 && (
          <CAlert color="warning" className="py-2 small">
            Belum ada kategori aset. Tambahkan kategori terlebih dahulu di halaman{' '}
            <Link to="/admin/inventaris/master" onClick={onTutup}>
              Ruangan &amp; Kategori
            </Link>
            .
          </CAlert>
        )}
        {galatLain.length > 0 && (
          <CAlert color="danger" className="py-2">
            {galatLain.map((e) => (
              <div key={`${e.field}-${e.message}`}>{e.message}</div>
            ))}
          </CAlert>
        )}

        <CRow className="mb-3">
          <CFormLabel htmlFor="aset-kode" className="col-sm-3 col-form-label">
            Kode Aset <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="aset-kode"
              maxLength={50}
              placeholder="Mis. INV-ELK-001"
              value={nilai.kode_aset}
              invalid={pesan('kode_aset') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, kode_aset: e.target.value }))}
            />
            {pesan('kode_aset') && <CFormFeedback invalid className="d-block">{pesan('kode_aset')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="aset-nama" className="col-sm-3 col-form-label">
            Nama Aset <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="aset-nama"
              maxLength={200}
              placeholder="Mis. Proyektor Epson EB-X500"
              value={nilai.nama_aset}
              invalid={pesan('nama_aset') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, nama_aset: e.target.value }))}
            />
            {pesan('nama_aset') && <CFormFeedback invalid className="d-block">{pesan('nama_aset')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="aset-kategori" className="col-sm-3 col-form-label">
            Kategori <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormSelect
              id="aset-kategori"
              value={nilai.id_kategori}
              invalid={pesan('id_kategori') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, id_kategori: e.target.value }))}
            >
              <option value="">Pilih kategori…</option>
              {kategori.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.kode_kategori} - {k.nama_kategori}
                </option>
              ))}
            </CFormSelect>
            {pesan('id_kategori') && <CFormFeedback invalid className="d-block">{pesan('id_kategori')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="aset-ruangan" className="col-sm-3 col-form-label">
            Ruangan
          </CFormLabel>
          <CCol sm={9}>
            <CFormSelect
              id="aset-ruangan"
              value={nilai.id_ruangan}
              invalid={pesan('id_ruangan') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, id_ruangan: e.target.value }))}
            >
              <option value="">Tidak ditempatkan di ruangan</option>
              {ruangan.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.kode_ruangan} - {r.nama_ruangan}
                </option>
              ))}
            </CFormSelect>
            {pesan('id_ruangan') && <CFormFeedback invalid className="d-block">{pesan('id_ruangan')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="aset-merk" className="col-sm-3 col-form-label">
            Merk
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="aset-merk"
              maxLength={100}
              placeholder="Opsional, mis. Lenovo / Epson"
              value={nilai.merk}
              invalid={pesan('merk') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, merk: e.target.value }))}
            />
            {pesan('merk') && <CFormFeedback invalid className="d-block">{pesan('merk')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="aset-tahun" className="col-sm-3 col-form-label">
            Tahun Perolehan
          </CFormLabel>
          <CCol sm={4}>
            <CFormInput
              id="aset-tahun"
              inputMode="numeric"
              maxLength={4}
              placeholder="Mis. 2026"
              value={nilai.tahun_perolehan}
              invalid={pesan('tahun_perolehan') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, tahun_perolehan: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
            />
            {pesan('tahun_perolehan') && (
              <CFormFeedback invalid className="d-block">{pesan('tahun_perolehan')}</CFormFeedback>
            )}
          </CCol>
          <CFormLabel htmlFor="aset-harga" className="col-sm-2 col-form-label">
            Harga (Rp)
          </CFormLabel>
          <CCol sm={3}>
            <CFormInput
              id="aset-harga"
              inputMode="decimal"
              placeholder="Mis. 4500000"
              value={nilai.harga_perolehan}
              invalid={pesan('harga_perolehan') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, harga_perolehan: e.target.value }))}
            />
            {pesan('harga_perolehan') && (
              <CFormFeedback invalid className="d-block">{pesan('harga_perolehan')}</CFormFeedback>
            )}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="aset-sumber" className="col-sm-3 col-form-label">
            Sumber Dana
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="aset-sumber"
              list="aset-sumber-saran"
              maxLength={50}
              placeholder="Mis. BOS, Yayasan, Hibah"
              value={nilai.sumber_dana}
              invalid={pesan('sumber_dana') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, sumber_dana: e.target.value }))}
            />
            <datalist id="aset-sumber-saran">
              {SARAN_SUMBER_DANA.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
            {pesan('sumber_dana') && <CFormFeedback invalid className="d-block">{pesan('sumber_dana')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="aset-kondisi" className="col-sm-3 col-form-label">
            Kondisi <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={4}>
            <CFormInput
              id="aset-kondisi"
              list="aset-kondisi-saran"
              maxLength={15}
              placeholder="BAIK"
              value={nilai.kondisi}
              invalid={pesan('kondisi') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, kondisi: e.target.value }))}
            />
            <datalist id="aset-kondisi-saran">
              {SARAN_KONDISI_ASET.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
            {pesan('kondisi') && <CFormFeedback invalid className="d-block">{pesan('kondisi')}</CFormFeedback>}
          </CCol>
          <CFormLabel htmlFor="aset-status" className="col-sm-2 col-form-label">
            Status <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={3}>
            <CFormInput
              id="aset-status"
              list="aset-status-saran"
              maxLength={15}
              placeholder="AKTIF"
              value={nilai.status}
              invalid={pesan('status') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, status: e.target.value }))}
            />
            <datalist id="aset-status-saran">
              {SARAN_STATUS_ASET.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
            {pesan('status') && <CFormFeedback invalid className="d-block">{pesan('status')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-2">
          <CFormLabel htmlFor="aset-catatan" className="col-sm-3 col-form-label">
            Catatan
          </CFormLabel>
          <CCol sm={9}>
            <CFormTextarea
              id="aset-catatan"
              rows={3}
              maxLength={2000}
              placeholder="Keterangan tambahan atau lokasi spesifik (opsional)"
              value={nilai.catatan}
              invalid={pesan('catatan') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, catatan: e.target.value }))}
            />
            {pesan('catatan') && <CFormFeedback invalid className="d-block">{pesan('catatan')}</CFormFeedback>}
          </CCol>
        </CRow>
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={onTutup} disabled={simpan.isPending}>
          Batal
        </CButton>
        <CButton color="primary" onClick={kirimForm} disabled={simpan.isPending}>
          {simpan.isPending && <CSpinner size="sm" className="me-2" />}
          {mode === 'tambah' ? 'Simpan Aset' : 'Simpan Perubahan'}
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
