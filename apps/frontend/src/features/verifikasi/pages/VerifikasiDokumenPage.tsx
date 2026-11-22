import { CAlert, CButton, CCard, CCardBody, CFormInput, CFormLabel, CSpinner } from '@coreui/react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ambil, ApiError } from '../../../lib/api-client';
import { rupiah } from '../../keuangan/keuangan';
import { hashSama, potongHash, sha256Hex, tanggalWib, type HasilVerifikasi } from '../verifikasi';

/**
 * PUB-05 Verifikasi Dokumen (F5-07, BUG-041). Publik, tanpa login dan tanpa `X-Jenjang`: halaman hanya meneruskan token ke
 * `GET /verifikasi/:token`. Catatan GAP-21: QR di PDF rapor saat ini masih menunjuk ke alamat API, bukan ke halaman ini;
 * mengubah alamat QR adalah keputusan Yosua (spesifikasi `docs/04_frontend/halaman/publik/PUB-05-verifikasi-dokumen.md`).
 */
export function VerifikasiDokumenPage() {
  const { token = '' } = useParams();
  const q = useQuery({
    queryKey: ['verifikasi', token],
    queryFn: () => ambil<HasilVerifikasi>(`/verifikasi/${encodeURIComponent(token)}`, { jenjang: null }),
    retry: false,
  });
  const [cek, setCek] = useState<{ nama: string; cocok: boolean } | null>(null);
  const [menghitung, setMenghitung] = useState(false);

  const periksaBerkas = async (berkas: File | undefined, acuan: string) => {
    if (!berkas) return;
    setMenghitung(true);
    try {
      setCek({ nama: berkas.name, cocok: hashSama(await sha256Hex(await berkas.arrayBuffer()), acuan) });
    } finally {
      setMenghitung(false);
    }
  };

  return (
    <div className="mx-auto py-4 px-3" style={{ maxWidth: 560 }}>
      <h4 className="mb-3">Verifikasi Dokumen</h4>
      {q.isLoading && <CSpinner size="sm" />}

      {q.isError && (
        <CAlert color="danger">
          <div className="fs-5 fw-semibold mb-1">Dokumen tidak dapat diverifikasi</div>
          <div>{q.error instanceof ApiError ? q.error.message : 'Terjadi kesalahan'}</div>
          <div className="small mt-2">Bila Anda yakin dokumen ini diterbitkan sekolah, hubungi sekolah yang bersangkutan.</div>
        </CAlert>
      )}

      {q.data && (
        <>
          <CAlert color="success">
            <div className="fs-5 fw-semibold">Dokumen Asli</div>
            <div className="small">
              {q.data.data.jenis_dokumen === 'Kwitansi Pembayaran'
                ? 'Kwitansi pembayaran ini sah dan tercatat pada sistem keuangan sekolah.'
                : 'Dokumen ini diterbitkan dan ditandatangani secara digital oleh sekolah.'}
            </div>
          </CAlert>
          <CCard className="mb-3">
            <CCardBody>
              <dl className="row mb-0">
                <dt className="col-5">Jenis dokumen</dt><dd className="col-7">{q.data.data.jenis_dokumen}</dd>
                {q.data.data.no_kwitansi && (<><dt className="col-5">No. kwitansi</dt><dd className="col-7"><code>{q.data.data.no_kwitansi}</code></dd></>)}
                <dt className="col-5">Nama siswa</dt><dd className="col-7">{q.data.data.nama_siswa}</dd>
                <dt className="col-5">Nomor induk</dt><dd className="col-7">{q.data.data.nomor_induk}</dd>
                {q.data.data.uraian && (<><dt className="col-5">Uraian</dt><dd className="col-7">{q.data.data.uraian}</dd></>)}
                {q.data.data.nominal_bayar !== undefined && (<><dt className="col-5">Nominal dibayar</dt><dd className="col-7 fw-semibold">{rupiah(q.data.data.nominal_bayar)}</dd></>)}
                {q.data.data.metode_pembayaran && (<><dt className="col-5">Metode</dt><dd className="col-7">{q.data.data.metode_pembayaran}</dd></>)}
                {q.data.data.petugas && (<><dt className="col-5">Petugas kasir</dt><dd className="col-7">{q.data.data.petugas}</dd></>)}
                <dt className="col-5">Periode</dt><dd className="col-7">{q.data.data.semester} · {q.data.data.tahun_ajaran}</dd>
                <dt className="col-5">Penerbit</dt><dd className="col-7">{q.data.data.jenjang}</dd>
                <dt className="col-5">{q.data.data.jenis_dokumen === 'Kwitansi Pembayaran' ? 'Tanggal bayar' : 'Ditandatangani'}</dt>
                <dd className="col-7">{tanggalWib(q.data.data.ditandatangani_pada)}</dd>
                {q.data.data.sha256_hash && (
                  <>
                    <dt className="col-5">Sidik jari berkas</dt>
                    <dd className="col-7">
                      <code title={q.data.data.sha256_hash}>{potongHash(q.data.data.sha256_hash)}</code>{' '}
                      <CButton size="sm" color="secondary" variant="ghost" onClick={() => void navigator.clipboard?.writeText(q.data.data.sha256_hash ?? '')}>Salin</CButton>
                    </dd>
                  </>
                )}
              </dl>
            </CCardBody>
          </CCard>

          {q.data.data.jenis_dokumen !== 'Kwitansi Pembayaran' && (q.data.data.sha256_hash ? (
            <CCard>
              <CCardBody>
                <CFormLabel htmlFor="berkas-pdf" className="fw-semibold">Periksa berkas PDF Anda</CFormLabel>
                <div className="small text-body-secondary mb-2">Berkas diperiksa di perangkat Anda dan tidak dikirim ke server.</div>
                <CFormInput id="berkas-pdf" type="file" accept="application/pdf"
                  onChange={(e) => void periksaBerkas(e.target.files?.[0], q.data.data.sha256_hash ?? '')} />
                {menghitung && <CSpinner size="sm" className="mt-2" />}
                {cek && !menghitung && (
                  <CAlert color={cek.cocok ? 'success' : 'warning'} className="mt-2 mb-0">
                    {cek.cocok ? `"${cek.nama}" sama persis dengan berkas resmi.` : `"${cek.nama}" berbeda dari berkas resmi (mungkin sudah diubah, atau bukan berkas yang sama).`}
                  </CAlert>
                )}
              </CCardBody>
            </CCard>
          ) : (
            <div className="small text-body-secondary">Berkas PDF resmi sedang diproses, jadi pemeriksaan berkas belum tersedia.</div>
          ))}
        </>
      )}
    </div>
  );
}
