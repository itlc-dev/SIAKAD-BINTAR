import { CAlert, CButton, CFormInput, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CPagination, CPaginationItem, CProgress, CSpinner, CTable } from '@coreui/react';
import { CONTENT_TYPE_XLSX, type DetailImpor, type JenisImpor, type TerapkanImporResult, type UnggahImporResult } from '@siakad/shared-types';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ambil, ApiError, kirim } from '../../lib/api-client';
import { unduhCsv } from '../../lib/download';
import { adalahBerkasImpor, barisKesalahanCsv, ringkasanHasil } from './import-util';

/**
 * ADM-07: satu dialog untuk semua jenis impor, tiga langkah sesuai kontrak `/import/batch` (BUG-007):
 * 1. unggah CSV mentah (`POST /import/batch?jenis=`, `Content-Type: text/csv`), backend langsung memvalidasi;
 * 2. pratinjau dari `GET /import/batch/:id`: ringkasan batch, kolom yang diabaikan, dan baris gagal (berpaginasi);
 * 3. "Terapkan" (`POST /import/batch/:id/terapkan`, hanya AJ): baris valid masuk, baris bergalat dilewati.
 * Frontend tidak membaca isi berkas (parsing di backend). Format per jenis: `.csv` (SISWA) atau `.xlsx` unduhan Dapodik (SISWA_DAPODIK).
 */
export interface JenisImport {
  /** Dipakai untuk nama berkas templat dan kesalahan. */
  kode: string;
  label: string;
  /** Nilai `?jenis=` (`JENIS_IMPOR_LIST` di shared-types). */
  jenis: JenisImpor;
  /** Baris judul templat (header baku backend). Kosong bila tidak ada templat (berkas diunduh dari sistem lain, mis. Dapodik). */
  kolom: string[];
  /** Format berkas. Bawaan csv. */
  format?: 'csv' | 'xlsx';
  /** Kalimat pembuka di langkah unggah; bawaan sesuai format. */
  petunjuk?: string;
}

const BARIS_PER_HALAMAN = 20;
const pesanGalat = (err: unknown) => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

const PETUNJUK_CSV =
  'Unggah berkas CSV. Semua baris diperiksa dulu dan hasilnya ditampilkan sebelum data disimpan. Baris yang bergalat dilewati saat diterapkan, baris yang valid tetap masuk.';

export function ImportWizard(p: { tampil: boolean; onTutup: () => void; jenis: JenisImport; onSelesai: () => void }) {
  const format = p.jenis.format ?? 'csv';
  const [berkas, setBerkas] = useState<File | null>(null);
  const [progres, setProgres] = useState(0);
  const [unggahan, setUnggahan] = useState<UnggahImporResult | null>(null);
  const [hasil, setHasil] = useState<TerapkanImporResult | null>(null);
  const [halaman, setHalaman] = useState(1);
  const [galat, setGalat] = useState<string | null>(null);
  const [salahFormat, setSalahFormat] = useState(false);

  const unggah = useMutation({
    mutationFn: (f: File) =>
      kirim<UnggahImporResult>('/import/batch', f, {
        params: { jenis: p.jenis.jenis, nama_berkas: f.name },
        headers: { 'Content-Type': format === 'xlsx' ? CONTENT_TYPE_XLSX : 'text/csv' },
        timeout: 120_000,
        onUploadProgress: (e) => setProgres(e.total ? Math.round((e.loaded / e.total) * 100) : 0),
      }),
    onSuccess: (r) => {
      setUnggahan(r.data);
      setHalaman(1);
      setGalat(null);
    },
    onError: (err) => setGalat(pesanGalat(err)),
  });

  const idBatch = unggahan?.batch.id;
  const detail = useQuery({
    queryKey: ['import', 'batch', idBatch, halaman],
    queryFn: () => ambil<DetailImpor>(`/import/batch/${idBatch}`, { params: { page: halaman, limit: BARIS_PER_HALAMAN } }),
    enabled: idBatch !== undefined && hasil === null,
  });

  const terapkan = useMutation({
    mutationFn: () => kirim<TerapkanImporResult>(`/import/batch/${idBatch}/terapkan`, undefined, { timeout: 120_000 }),
    onSuccess: (r) => {
      setHasil(r.data);
      setGalat(null);
      p.onSelesai();
    },
    onError: (err) => setGalat(pesanGalat(err)),
  });

  function pilih(f: File | null) {
    setGalat(null);
    setProgres(0);
    const valid = f === null || adalahBerkasImpor(f.name, format);
    setSalahFormat(!valid);
    setBerkas(valid ? f : null);
  }

  function tutup() {
    setBerkas(null);
    setUnggahan(null);
    setHasil(null);
    setGalat(null);
    setProgres(0);
    setSalahFormat(false);
    p.onTutup();
  }

  const batch = unggahan?.batch;
  const baris = detail.data?.data.baris_gagal ?? [];
  const totalHalaman = detail.data?.meta?.total_pages ?? 1;
  const sibuk = unggah.isPending || terapkan.isPending;

  return (
    <CModal visible={p.tampil} size="lg" backdrop="static" onClose={tutup}>
      <CModalHeader>
        <CModalTitle>Import {p.jenis.label}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {hasil ? (
          <CAlert color="success" className="mb-0">
            {ringkasanHasil(hasil).map((baris) => <div key={baris}>{baris}</div>)}
          </CAlert>
        ) : !batch ? (
          <>
            <p>{p.jenis.petunjuk ?? PETUNJUK_CSV}</p>
            {p.jenis.kolom.length > 0 && <div className="mb-3">
              <CButton size="sm" color="secondary" variant="outline" onClick={() => unduhCsv(`templat-${p.jenis.kode}.csv`, [p.jenis.kolom])}>
                Unduh templat CSV
              </CButton>
            </div>}
            <CFormInput
              type="file"
              accept={format === 'xlsx' ? '.xlsx' : '.csv,text/csv'}
              aria-label="Berkas import"
              invalid={salahFormat}
              feedbackInvalid={format === 'xlsx' ? 'Format berkas harus .xlsx (bukan .xls)' : 'Format berkas harus .csv'}
              disabled={unggah.isPending}
              onChange={(e) => pilih(e.target.files?.[0] ?? null)}
            />
            {unggah.isPending && <CProgress className="mt-3" value={progres}>{progres}%</CProgress>}
          </>
        ) : (
          <>
            <CAlert color={batch.baris_gagal > 0 ? 'warning' : 'info'}>
              <div><strong>{batch.nama_berkas}</strong>: {batch.total_baris} baris, {batch.baris_valid} valid, {batch.baris_gagal} bergalat.</div>
              {unggahan.kolom_diabaikan.length > 0 && <div className="small mt-1">Kolom diabaikan ({format === 'xlsx' ? 'tidak dipakai SIAKAD, termasuk NIK' : 'bukan bagian templat'}): {unggahan.kolom_diabaikan.join(', ')}</div>}
            </CAlert>
            {batch.baris_gagal > 0 && (
              <>
                {detail.isLoading ? (
                  <CSpinner size="sm" />
                ) : detail.isError ? (
                  <p className="text-danger">{pesanGalat(detail.error)}</p>
                ) : (
                  <CTable small bordered className="bg-body">
                    <thead>
                      <tr><th style={{ width: '6rem' }}>Baris</th><th>Galat</th></tr>
                    </thead>
                    <tbody>
                      {baris.map((b) => (
                        <tr key={b.no_baris}><td>{b.no_baris}</td><td>{b.galat.join('; ')}</td></tr>
                      ))}
                    </tbody>
                  </CTable>
                )}
                {totalHalaman > 1 && (
                  <CPagination size="sm" aria-label="Halaman galat">
                    <CPaginationItem disabled={halaman <= 1} onClick={() => setHalaman(halaman - 1)}>Sebelumnya</CPaginationItem>
                    <CPaginationItem disabled>{halaman} / {totalHalaman}</CPaginationItem>
                    <CPaginationItem disabled={halaman >= totalHalaman} onClick={() => setHalaman(halaman + 1)}>Berikutnya</CPaginationItem>
                  </CPagination>
                )}
                <CButton size="sm" color="danger" variant="outline" disabled={baris.length === 0} onClick={() => unduhCsv(`kesalahan-${p.jenis.kode}.csv`, barisKesalahanCsv(baris))}>
                  Unduh daftar kesalahan (halaman ini)
                </CButton>
              </>
            )}
          </>
        )}
        {galat && <CAlert color="danger" className="mt-3 mb-0">{galat}</CAlert>}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={tutup} disabled={sibuk}>{hasil ? 'Tutup' : 'Batal'}</CButton>
        {!batch && (
          <CButton color="primary" disabled={!berkas || sibuk} onClick={() => berkas && unggah.mutate(berkas)}>
            {unggah.isPending && <CSpinner size="sm" className="me-2" />}Unggah
          </CButton>
        )}
        {batch && !hasil && (
          <CButton color="primary" disabled={sibuk || batch.baris_valid === 0} onClick={() => terapkan.mutate()}>
            {terapkan.isPending && <CSpinner size="sm" className="me-2" />}Terapkan {batch.baris_valid} baris
          </CButton>
        )}
      </CModalFooter>
    </CModal>
  );
}
