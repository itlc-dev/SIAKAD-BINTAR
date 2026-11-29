import { CBadge, CButton, CCard, CCardBody } from '@coreui/react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { daftarPrestasiSaya } from '../api';
import { kunciPrestasi } from '../components/kunci';
import { labelSemesterPrestasi, LABEL_JENIS, LABEL_TINGKAT, WARNA_JENIS, WARNA_TINGKAT } from '../prestasi';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');
const LIMIT = 10;

/** Prestasi Saya (N12): daftar prestasi milik siswa yang login, baca-saja. Dicatat oleh wali kelas, BK, atau TU. */
export function PrestasiSayaPage() {
  const [halaman, setHalaman] = useState(1);
  const query = useQuery({
    queryKey: [...kunciPrestasi(), 'saya', halaman],
    queryFn: () => daftarPrestasiSaya({ page: halaman, limit: LIMIT }),
  });
  const baris = query.data?.data ?? [];
  const totalHalaman = Math.max(1, Math.ceil((query.data?.meta?.total ?? 0) / LIMIT));

  return (
    <PanelCard judul="Prestasi Saya">
      {query.isError ? (
        <div className="text-center py-4">
          <p className="text-danger">{pesanGalat(query.error)}</p>
          <CButton size="sm" color="primary" onClick={() => void query.refetch()}>
            Coba Lagi
          </CButton>
        </div>
      ) : query.isPending ? null : baris.length === 0 ? (
        <p className="text-body-secondary text-center py-4 mb-0">Belum ada prestasi yang dicatat.</p>
      ) : (
        <div className="d-flex flex-column gap-3">
          {baris.map((p) => (
            <CCard key={p.id}>
              <CCardBody>
                <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                  <CBadge color={WARNA_JENIS[p.jenis]}>{LABEL_JENIS[p.jenis]}</CBadge>
                  <CBadge color={WARNA_TINGKAT[p.tingkat]}>{LABEL_TINGKAT[p.tingkat]}</CBadge>
                  <small className="text-body-secondary">{labelSemesterPrestasi(p)}</small>
                </div>
                <h6 className="mb-1">{p.nama}</h6>
                {p.keterangan && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{p.keterangan}</div>}
              </CCardBody>
            </CCard>
          ))}
        </div>
      )}
      {totalHalaman > 1 && (
        <div className="d-flex justify-content-between align-items-center mt-3">
          <CButton size="sm" color="secondary" variant="outline" disabled={halaman <= 1} onClick={() => setHalaman(halaman - 1)}>
            Sebelumnya
          </CButton>
          <small className="text-body-secondary">
            Halaman {halaman} dari {totalHalaman}
          </small>
          <CButton size="sm" color="secondary" variant="outline" disabled={halaman >= totalHalaman} onClick={() => setHalaman(halaman + 1)}>
            Berikutnya
          </CButton>
        </div>
      )}
    </PanelCard>
  );
}
