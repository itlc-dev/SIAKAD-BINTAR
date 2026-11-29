import { CAlert, CButton, CCard, CCardBody, CFormInput, CFormLabel } from '@coreui/react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ekstrakToken } from '../token';

/**
 * Beranda `verifikasi.<domain>` (Gelombang 3 · S3). Dokumen resmi (rapor, surat, kwitansi) memuat QR yang langsung membuka
 * `/verifikasi/<token>`; halaman ini untuk yang tidak bisa memindai QR: tempel tautan atau token dari dokumen.
 */
export function VerifikasiBerandaPage() {
  const navigate = useNavigate();
  const [isian, setIsian] = useState('');
  const [galat, setGalat] = useState<string | null>(null);

  function periksa() {
    const token = ekstrakToken(isian);
    if (!token) {
      setGalat('Tautan atau kode verifikasi tidak dikenali. Salin utuh dari dokumen atau pindai ulang kode QR-nya.');
      return;
    }
    setGalat(null);
    navigate(`/verifikasi/${encodeURIComponent(token)}`);
  }

  return (
    <div className="mx-auto py-4 px-3" style={{ maxWidth: 560 }}>
      <div className="text-body-secondary small">Yayasan Pendidikan Bina Taruna</div>
      <h1 className="h4 mb-3">Verifikasi Dokumen</h1>
      <CCard className="mb-3">
        <CCardBody>
          <p className="mb-2">Pastikan rapor, surat, atau kwitansi yang Anda terima benar-benar diterbitkan sekolah.</p>
          <ol className="small ps-3 mb-0">
            <li>Pindai kode QR di dokumen dengan kamera ponsel; halaman hasil terbuka otomatis.</li>
            <li>Atau tempel tautan / kode verifikasi yang tercetak di dokumen pada kolom di bawah.</li>
          </ol>
        </CCardBody>
      </CCard>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          periksa();
        }}
      >
        <CFormLabel htmlFor="verif-isian">Tautan atau kode verifikasi</CFormLabel>
        <CFormInput id="verif-isian" value={isian} autoComplete="off" spellCheck={false} placeholder="https://verifikasi…/verifikasi/… atau kode" invalid={galat !== null} onChange={(e) => setIsian(e.target.value)} />
        {galat && (
          <CAlert color="warning" className="mt-3 mb-0 py-2">
            {galat}
          </CAlert>
        )}
        <CButton type="submit" color="primary" className="mt-3" disabled={isian.trim() === ''}>
          Periksa
        </CButton>
      </form>
      <p className="text-body-secondary small mt-4 mb-0">Halaman ini tidak meminta login dan tidak menyimpan data yang Anda tempel.</p>
    </div>
  );
}
