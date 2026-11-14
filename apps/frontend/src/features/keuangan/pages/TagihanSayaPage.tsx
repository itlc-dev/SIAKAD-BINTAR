import { CAlert, CBadge, CCard, CCardBody, CSpinner } from '@coreui/react';
import { useQuery } from '@tanstack/react-query';
import { host } from '../../../app/host';
import { tanggalIndonesia } from '../../../lib/format';
import { ApiError } from '../../../lib/api-client';
import { tagihanSaya } from '../api';
import { labelStatusTagihan, namaBulan, rupiah } from '../keuangan';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * SO-03 Tagihan (portal siswa, mobile-first; sprint Putaran 5). Pembayaran tetap lewat kasir sekolah. Orang tua menyusul pemilih anak
 * (GAP-22); endpoint sudah menerima ORANG_TUA dengan id_siswa.
 */
export function TagihanSayaPage() {
  const q = useQuery({ queryKey: [host.jenjang ?? 'YAYASAN', 'keuangan', 'tagihan-saya'], queryFn: () => tagihanSaya() });
  const d = q.data?.data;

  return (
    <>
      <h4 className="mb-3">Tagihan</h4>
      {q.isLoading && <CSpinner size="sm" />}
      {q.isError && <CAlert color="danger">{pesanGalat(q.error)}</CAlert>}
      {d && (
        <>
          <CAlert color={d.total_tunggakan > 0 ? 'warning' : 'success'}>
            {d.total_tunggakan > 0
              ? <>Tunggakan SPP yang sudah jatuh tempo: <strong>{rupiah(d.total_tunggakan)}</strong>. Pembayaran dilakukan di kasir sekolah.</>
              : 'Tidak ada tunggakan SPP yang jatuh tempo.'}
          </CAlert>
          {d.tagihan.length === 0 && <p className="text-body-secondary">Belum ada tagihan di semester ini.</p>}
          {d.tagihan.map((t) => {
            const l = labelStatusTagihan(t.status_tagihan);
            return (
              <CCard key={t.id} className="mb-2">
                <CCardBody className="d-flex justify-content-between align-items-center gap-2 py-2">
                  <div>
                    <div className="fw-semibold">{t.jenis_tagihan} · {namaBulan(t.bulan)}</div>
                    <div className="small text-body-secondary">Jatuh tempo {tanggalIndonesia(t.tgl_jatuh_tempo)}</div>
                  </div>
                  <div className="text-end">
                    <div>{rupiah(t.status_tagihan === 'LUNAS' ? t.total_tagihan : t.sisa_tagihan)}</div>
                    <CBadge color={l.warna}>{l.teks}</CBadge> {t.terlambat && <CBadge color="danger">Lewat</CBadge>}
                  </div>
                </CCardBody>
              </CCard>
            );
          })}
        </>
      )}
    </>
  );
}
