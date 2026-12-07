import { CAlert, CBadge, CButton, CButtonGroup, CCard, CCardBody, CProgress, CSpinner } from '@coreui/react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { useAnakOrtu } from '../../orang-tua/AnakOrtuContext';
import { tagihanSaya } from '../api';
import { labelStatusTagihan, namaBulan, rupiah } from '../keuangan';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

type FilterTagihan = 'SEMUA' | 'BELUM' | 'LUNAS';

/**
 * SO-03 Tagihan (portal siswa & orang tua, mobile-first; ROLE-02).
 * Pembayaran dilakukan lewat kasir sekolah. Mendukung filter status dan menampilkan progres cicilan sebagian.
 */
export function TagihanSayaPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const { idSiswaAktif, siap } = useAnakOrtu();
  const [filter, setFilter] = useState<FilterTagihan>('SEMUA');

  const q = useQuery({
    queryKey: [jenjang, 'keuangan', 'tagihan-saya', idSiswaAktif ?? 'saya'],
    queryFn: () => tagihanSaya(undefined, idSiswaAktif),
    enabled: siap,
  });
  const d = q.data?.data;

  const daftarTersaring = (d?.tagihan ?? []).filter((t) => {
    if (filter === 'BELUM') return t.status_tagihan === 'BELUM_BAYAR' || t.status_tagihan === 'SEBAGIAN';
    if (filter === 'LUNAS') return t.status_tagihan === 'LUNAS';
    return true;
  });

  const jumlahBelumLunas = (d?.tagihan ?? []).filter((t) => t.status_tagihan === 'BELUM_BAYAR' || t.status_tagihan === 'SEBAGIAN').length;
  const jumlahLunas = (d?.tagihan ?? []).filter((t) => t.status_tagihan === 'LUNAS').length;

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h4 className="mb-0">Tagihan &amp; SPP</h4>
        <div className="d-flex gap-2">
          <Link to="/transkrip-nilai" className="btn btn-sm btn-outline-secondary">Transkrip Nilai</Link>
          <Link to="/kartu-ujian" className="btn btn-sm btn-outline-secondary">Kartu Ujian</Link>
        </div>
      </div>

      {siap && q.isLoading && <CSpinner size="sm" />}
      {q.isError && <CAlert color="danger">{pesanGalat(q.error)}</CAlert>}

      {d && (
        <>
          <CAlert color={d.total_tunggakan > 0 ? 'warning' : 'success'}>
            {d.total_tunggakan > 0 ? (
              <>
                Tunggakan SPP yang sudah jatuh tempo: <strong>{rupiah(d.total_tunggakan)}</strong>. Pembayaran dilakukan di kasir sekolah.
              </>
            ) : (
              'Tidak ada tunggakan SPP yang jatuh tempo.'
            )}
          </CAlert>

          {d.tagihan.length > 0 && (
            <div className="mb-3">
              <CButtonGroup size="sm" role="group" aria-label="Saring status tagihan">
                <CButton color="primary" variant={filter === 'SEMUA' ? undefined : 'outline'} onClick={() => setFilter('SEMUA')}>
                  Semua ({d.tagihan.length})
                </CButton>
                <CButton color="primary" variant={filter === 'BELUM' ? undefined : 'outline'} onClick={() => setFilter('BELUM')}>
                  Belum Lunas ({jumlahBelumLunas})
                </CButton>
                <CButton color="primary" variant={filter === 'LUNAS' ? undefined : 'outline'} onClick={() => setFilter('LUNAS')}>
                  Lunas ({jumlahLunas})
                </CButton>
              </CButtonGroup>
            </div>
          )}

          {daftarTersaring.length === 0 && (
            <p className="text-body-secondary">
              {d.tagihan.length === 0 ? 'Belum ada tagihan di semester ini.' : 'Tidak ada tagihan pada kategori ini.'}
            </p>
          )}

          {daftarTersaring.map((t) => {
            const l = labelStatusTagihan(t.status_tagihan);
            const persenBayar = t.total_tagihan > 0 ? Math.min(100, Math.round((t.total_dibayar / t.total_tagihan) * 100)) : 0;
            return (
              <CCard key={t.id} className="mb-2">
                <CCardBody className="py-2">
                  <div className="d-flex justify-content-between align-items-start gap-2">
                    <div>
                      <div className="fw-semibold">
                        {t.jenis_tagihan}
                        {t.bulan ? ` · ${namaBulan(t.bulan)}` : ''}
                      </div>
                      <div className="small text-body-secondary">Jatuh tempo {tanggalIndonesia(t.tgl_jatuh_tempo)}</div>
                    </div>
                    <div className="text-end">
                      <div className="fw-semibold">{rupiah(t.status_tagihan === 'LUNAS' ? t.total_tagihan : t.sisa_tagihan)}</div>
                      <div className="d-flex justify-content-end gap-1 flex-wrap mt-1">
                        <CBadge color={l.warna}>{l.teks}</CBadge>
                        {t.terlambat && <CBadge color="danger">Lewat</CBadge>}
                      </div>
                    </div>
                  </div>
                  {t.status_tagihan === 'SEBAGIAN' && (
                    <div className="mt-2">
                      <div className="small text-body-secondary mb-1">
                        Terbayar {rupiah(t.total_dibayar)} dari {rupiah(t.total_tagihan)} ({persenBayar}%)
                      </div>
                      <CProgress value={persenBayar} height={6} />
                    </div>
                  )}
                </CCardBody>
              </CCard>
            );
          })}
        </>
      )}
    </>
  );
}
