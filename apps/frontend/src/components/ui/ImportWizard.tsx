import { CAlert, CButton, CFormInput, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CProgress, CTable } from '@coreui/react';
import type { ApiFieldError } from '@siakad/shared-types';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError, kirim } from '../../lib/api-client';
import { unduhCsv } from '../../lib/download';

/**
 * ADM-07: satu dialog untuk semua jenis impor. Frontend tidak membaca isi berkas (parsing di backend). Backend memvalidasi
 * semua baris dulu lalu menyimpan dalam satu transaksi, jadi hasilnya berhasil seluruhnya atau gagal seluruhnya.
 */
export interface JenisImport {
  /** Dipakai untuk nama berkas templat. */
  kode: string;
  label: string;
  endpoint: string;
  /** Baris judul templat. SEMENTARA: daftar final menunggu kontrak (GAP-37, Bayu). */
  kolom: string[];
}

interface HasilImport {
  baris_diimpor: number;
}

const EKSTENSI_BOLEH = /\.(csv|xlsx)$/i;

/** `baris.12.nisn` → { baris: 12, kolom: 'nisn' }. Isi baris sengaja tidak ditampilkan (bisa memuat NIK atau nama). */
function uraikan(e: ApiFieldError): { baris: string; kolom: string; pesan: string } {
  const m = /^baris\.(\d+)\.(.+)$/.exec(e.field);
  return { baris: m?.[1] ?? '-', kolom: m?.[2] ?? e.field, pesan: e.message };
}

export function ImportWizard(p: { tampil: boolean; onTutup: () => void; jenis: JenisImport; onSelesai: () => void }) {
  const [berkas, setBerkas] = useState<File | null>(null);
  const [progres, setProgres] = useState(0);
  const [hasil, setHasil] = useState<HasilImport | null>(null);
  const [galat, setGalat] = useState<{ pesan: string; baris: ApiFieldError[] } | null>(null);
  const [salahFormat, setSalahFormat] = useState(false);

  const unggah = useMutation({
    mutationFn: (f: File) => {
      const body = new FormData();
      body.append('file', f);
      return kirim<HasilImport>(p.jenis.endpoint, body, {
        onUploadProgress: (e) => setProgres(e.total ? Math.round((e.loaded / e.total) * 100) : 0),
      });
    },
    onSuccess: (r) => {
      setHasil(r.data);
      setGalat(null);
      p.onSelesai();
    },
    onError: (err) => {
      setHasil(null);
      setGalat({
        pesan: err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server',
        baris: err instanceof ApiError ? (err.errors ?? []) : [],
      });
    },
  });

  function pilih(f: File | null) {
    setHasil(null);
    setGalat(null);
    setProgres(0);
    const valid = f === null || EKSTENSI_BOLEH.test(f.name);
    setSalahFormat(!valid);
    setBerkas(valid ? f : null);
  }

  const kesalahan = (galat?.baris ?? []).map(uraikan);

  return (
    <CModal visible={p.tampil} size="lg" backdrop="static" onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>Import {p.jenis.label}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {hasil ? (
          <CAlert color="success" className="mb-0">{hasil.baris_diimpor} baris diimpor.</CAlert>
        ) : (
          <>
            <p>
              Semua baris diperiksa dulu. Jika ada satu baris salah, tidak ada data yang disimpan.
            </p>
            <div className="mb-3">
              <CButton size="sm" color="secondary" variant="outline" onClick={() => unduhCsv(`templat-${p.jenis.kode}.csv`, [p.jenis.kolom])}>
                Unduh templat CSV
              </CButton>
            </div>
            <CFormInput
              type="file"
              accept=".csv,.xlsx"
              aria-label="Berkas import"
              invalid={salahFormat}
              feedbackInvalid="Format berkas harus .csv atau .xlsx"
              disabled={unggah.isPending}
              onChange={(e) => pilih(e.target.files?.[0] ?? null)}
            />
            {unggah.isPending && <CProgress className="mt-3" value={progres}>{progres}%</CProgress>}
            {galat && (
              <CAlert color="danger" className="mt-3 mb-0">
                <div>{galat.pesan}</div>
                {kesalahan.length > 0 && (
                  <>
                    <CTable small bordered className="mt-2 bg-body">
                      <thead>
                        <tr><th>Baris</th><th>Kolom</th><th>Pesan</th></tr>
                      </thead>
                      <tbody>
                        {kesalahan.map((k) => (
                          <tr key={`${k.baris}-${k.kolom}-${k.pesan}`}><td>{k.baris}</td><td>{k.kolom}</td><td>{k.pesan}</td></tr>
                        ))}
                      </tbody>
                    </CTable>
                    <CButton
                      size="sm"
                      color="danger"
                      variant="outline"
                      onClick={() => unduhCsv(`kesalahan-${p.jenis.kode}.csv`, [['baris', 'kolom', 'pesan'], ...kesalahan.map((k) => [k.baris, k.kolom, k.pesan])])}
                    >
                      Unduh daftar kesalahan
                    </CButton>
                  </>
                )}
              </CAlert>
            )}
          </>
        )}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup} disabled={unggah.isPending}>{hasil ? 'Tutup' : 'Batal'}</CButton>
        {!hasil && (
          <CButton color="primary" disabled={!berkas || unggah.isPending} onClick={() => berkas && unggah.mutate(berkas)}>
            Unggah
          </CButton>
        )}
      </CModalFooter>
    </CModal>
  );
}
