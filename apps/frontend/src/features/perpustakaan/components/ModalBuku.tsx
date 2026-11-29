import { CAlert, CButton, CCol, CFormFeedback, CFormInput, CFormLabel, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CRow, CSpinner } from '@coreui/react';
import type { ApiFieldError, BukuItem } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { buatBuku, daftarKategoriBuku, ubahBuku } from '../api';
import { FORM_BUKU_AWAL, keBodyBuatBuku, keBodyUbahBuku, validasiBuku, type FormBukuNilai } from '../perpustakaan';
import { kunciPustaka } from './kunci';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');
const FIELD_FORM = new Set(['id_kategori', 'judul', 'isbn', 'pengarang', 'penerbit', 'tahun_terbit', 'lokasi_rak']);

/** Tambah buku (`buku` kosong) atau ubah metadata. Eksemplar (kode barcode) ditambahkan dari detail buku, bukan di sini. */
export function ModalBuku(p: { buku?: BukuItem; onTutup: () => void; onSimpan?: (b: BukuItem) => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const kategori = useQuery({ queryKey: [...kunciPustaka(), 'kategori'], queryFn: () => daftarKategoriBuku() });
  const [nilai, setNilai] = useState<FormBukuNilai>(() =>
    p.buku
      ? { id_kategori: p.buku.id_kategori, judul: p.buku.judul, isbn: p.buku.isbn ?? '', pengarang: p.buku.pengarang ?? '', penerbit: p.buku.penerbit ?? '', tahun_terbit: p.buku.tahun_terbit ? String(p.buku.tahun_terbit) : '', lokasi_rak: p.buku.lokasi_rak ?? '' }
      : FORM_BUKU_AWAL,
  );
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);
  const ubah = (s: Partial<FormBukuNilai>) => setNilai((n) => ({ ...n, ...s }));

  const simpan = useMutation({
    mutationFn: () => (p.buku ? ubahBuku(p.buku.id, keBodyUbahBuku(nilai)) : buatBuku(keBodyBuatBuku(nilai))),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciPustaka() });
      p.onSimpan?.(res.data);
      p.onTutup();
      dialog.sukses(res.message || 'Buku tersimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const pesan = (f: string) => galat?.find((e) => e.field === f)?.message;
  const galatLain = (galat ?? []).filter((e) => !FIELD_FORM.has(e.field));
  const teks = (id: string, label: string, f: keyof FormBukuNilai, maks: number, wajib = false, placeholder?: string) => (
    <CRow className="mb-3">
      <CFormLabel htmlFor={id} className="col-sm-3 col-form-label">
        {label} {wajib && <span className="text-danger">*</span>}
      </CFormLabel>
      <CCol sm={9}>
        <CFormInput id={id} maxLength={maks} placeholder={placeholder} value={nilai[f]} invalid={pesan(f) !== undefined} onChange={(e) => ubah({ [f]: e.target.value })} />
        {pesan(f) && <CFormFeedback invalid className="d-block">{pesan(f)}</CFormFeedback>}
      </CCol>
    </CRow>
  );

  return (
    <CModal visible size="lg" backdrop="static" onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{p.buku ? 'Ubah Buku' : 'Tambah Buku'}</CModalTitle>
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
          <CFormLabel htmlFor="bk-kategori" className="col-sm-3 col-form-label">
            Kategori <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormSelect id="bk-kategori" value={nilai.id_kategori} disabled={kategori.isPending} invalid={pesan('id_kategori') !== undefined} onChange={(e) => ubah({ id_kategori: e.target.value })}>
              <option value="">{kategori.isPending ? 'Memuat kategori...' : 'Pilih kategori'}</option>
              {(kategori.data?.data ?? []).map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama_kategori} ({k.kode_kategori})
                </option>
              ))}
            </CFormSelect>
            {pesan('id_kategori') && <CFormFeedback invalid className="d-block">{pesan('id_kategori')}</CFormFeedback>}
            {kategori.isSuccess && (kategori.data?.data ?? []).length === 0 && <small className="text-body-secondary">Belum ada kategori. Buat dulu lewat tombol Kategori.</small>}
          </CCol>
        </CRow>
        {teks('bk-judul', 'Judul', 'judul', 255, true)}
        {teks('bk-isbn', 'ISBN', 'isbn', 20, false, 'Opsional')}
        {teks('bk-pengarang', 'Pengarang', 'pengarang', 150)}
        {teks('bk-penerbit', 'Penerbit', 'penerbit', 150)}
        {teks('bk-tahun', 'Tahun terbit', 'tahun_terbit', 4, false, 'mis. 2005')}
        {teks('bk-rak', 'Lokasi rak', 'lokasi_rak', 50, false, 'mis. A-03')}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup} disabled={simpan.isPending}>
          Batal
        </CButton>
        <CButton
          color="primary"
          disabled={simpan.isPending}
          onClick={() => {
            const g = validasiBuku(nilai);
            setGalat(g.length ? g : null);
            if (g.length === 0) simpan.mutate();
          }}
        >
          {simpan.isPending ? <CSpinner size="sm" /> : 'Simpan'}
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
