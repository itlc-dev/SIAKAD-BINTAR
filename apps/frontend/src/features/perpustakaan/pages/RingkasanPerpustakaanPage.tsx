import { CAlert, CCard, CCardBody, CCol, CRow, CSpinner } from '@coreui/react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ApiError } from '../../../lib/api-client';
import { angkaIndonesia } from '../../../lib/format';
import { rupiah } from '../../keuangan/keuangan';
import { ringkasanPerpustakaan } from '../api';
import { kunciPustaka } from '../components/kunci';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/** Ringkasan Perpustakaan Yayasan (petugas, admin, kepala sekolah): statistik koleksi dan sirkulasi lintas jenjang. */
export function RingkasanPerpustakaanPage() {
  const query = useQuery({ queryKey: [...kunciPustaka(), 'ringkasan'], queryFn: ringkasanPerpustakaan });
  const r = query.data?.data;
  const kartu: { label: string; nilai: number; warna?: string; tautan?: string }[] = r
    ? [
        { label: 'Kategori', nilai: r.total_kategori },
        { label: 'Judul buku', nilai: r.total_judul },
        { label: 'Eksemplar', nilai: r.total_eksemplar },
        { label: 'Tersedia', nilai: r.total_tersedia, warna: 'success' },
        { label: 'Sedang dipinjam', nilai: r.sedang_dipinjam, warna: 'warning', tautan: '/sirkulasi?status=DIPINJAM' },
        { label: 'Terlambat', nilai: r.terlambat, warna: r.terlambat > 0 ? 'danger' : undefined, tautan: '/sirkulasi?terlambat=true' },
      ]
    : [];

  return (
    <>
      <h2 className="h4 mb-3">Ringkasan Perpustakaan</h2>
      {query.isPending && <CSpinner size="sm" />}
      {query.isError && <CAlert color="danger">{pesanGalat(query.error)}</CAlert>}
      {r && (
        <>
          <CRow className="g-3 mb-4">
            {kartu.map(({ label, nilai, warna, tautan }) => (
              <CCol key={label} xs={6} md={4} lg={2}>
                {tautan ? (
                  <Link to={tautan} className="text-decoration-none">
                    <CCard className={warna ? `border-${warna}` : undefined}>
                      <CCardBody>
                        <div className="small text-body-secondary">{label}</div>
                        <div className={`fs-3 fw-semibold ${warna ? `text-${warna}` : ''}`}>{angkaIndonesia(nilai)}</div>
                      </CCardBody>
                    </CCard>
                  </Link>
                ) : (
                  <CCard className={warna ? `border-${warna}` : undefined}>
                    <CCardBody>
                      <div className="small text-body-secondary">{label}</div>
                      <div className={`fs-3 fw-semibold ${warna ? `text-${warna}` : ''}`}>{angkaIndonesia(nilai)}</div>
                    </CCardBody>
                  </CCard>
                )}
              </CCol>
            ))}
          </CRow>
          <p className="text-body-secondary">
            Lama pinjam bawaan {r.lama_pinjam_hari} hari, denda keterlambatan {rupiah(r.tarif_denda_harian)} per hari.
          </p>
          <div className="d-flex flex-wrap gap-2">
            <Link to="/sirkulasi" className="btn btn-primary btn-sm">
              Meja Sirkulasi
            </Link>
            <Link to="/koleksi" className="btn btn-outline-primary btn-sm">
              Kelola Koleksi
            </Link>
            <Link to="/katalog" className="btn btn-outline-secondary btn-sm">
              Katalog
            </Link>
          </div>
        </>
      )}
    </>
  );
}
