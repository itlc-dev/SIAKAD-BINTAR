import { CBadge, CButton, CFormSelect } from '@coreui/react';
import type { PendaftarPpdbRingkas, StatusPendaftaran } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { daftarPendaftar, daftarPeriode } from '../api';
import { DetailPendaftarModal } from '../components/DetailPendaftarModal';
import { kunciPpdb } from '../components/kunci';
import { labelKelengkapan, LABEL_STATUS_PENDAFTARAN, PILIHAN_STATUS_PENDAFTARAN, WARNA_STATUS_PENDAFTARAN } from '../ppdb';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/** ADM-36 · Pendaftar PPDB. Admin unit memeriksa berkas, menyeleksi, dan menjadikan pendaftar yang diterima sebagai siswa. */
export function PpdbPendaftarPage() {
  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [periodeId, setPeriodeId] = useState('');
  const [status, setStatus] = useState<StatusPendaftaran | ''>('');
  const [dibuka, setDibuka] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const periode = useQuery({ queryKey: [...kunciPpdb(), 'periode-pilihan'], queryFn: () => daftarPeriode({ limit: 100 }), retry: false });

  const query = useQuery({
    queryKey: [...kunciPpdb(), 'pendaftar', { halaman, batas, q: cariTunda, periodeId, status }],
    queryFn: () =>
      daftarPendaftar({
        page: halaman,
        limit: batas,
        ...(cariTunda ? { q: cariTunda } : {}),
        ...(periodeId ? { id_ppdb_periode: periodeId } : {}),
        ...(status ? { status } : {}),
      }),
  });

  const adaFilter = cari !== '' || periodeId !== '' || status !== '';
  const saring = (fn: () => void) => {
    fn();
    setHalaman(1);
  };

  const kolom: Kolom<PendaftarPpdbRingkas>[] = [
    { judul: 'No. Pendaftaran', lebar: '11rem', sel: (p) => p.no_pendaftaran },
    {
      judul: 'Nama',
      sel: (p) => (
        <div>
          <button type="button" className="btn btn-link p-0 text-start fw-medium" onClick={() => setDibuka(p.id)}>
            {p.nama_lengkap}
          </button>
          {p.asal_sekolah && <small className="text-body-secondary d-block">{p.asal_sekolah}</small>}
        </div>
      ),
    },
    { judul: 'Mendaftar', lebar: '9rem', sel: (p) => tanggalIndonesia(p.created_at) },
    { judul: 'Berkas', lebar: '9rem', rata: 'tengah', sel: (p) => labelKelengkapan(p) },
    { judul: 'Status', lebar: '10rem', sel: (p) => <CBadge color={WARNA_STATUS_PENDAFTARAN[p.status_pendaftaran]}>{LABEL_STATUS_PENDAFTARAN[p.status_pendaftaran]}</CBadge> },
    {
      judul: 'Aksi',
      rata: 'tengah',
      lebar: '6rem',
      sel: (p) => (
        <CButton size="sm" color="info" variant="outline" onClick={() => setDibuka(p.id)}>
          Buka
        </CButton>
      ),
    },
  ];

  return (
    <>
      <PanelCard judul="Pendaftar PPDB">
        <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
          {!periode.isError && (
            <div>
              <label htmlFor="ppdb-f-periode" className="form-label small mb-1">
                Periode
              </label>
              <CFormSelect id="ppdb-f-periode" size="sm" value={periodeId} onChange={(e) => saring(() => setPeriodeId(e.target.value))} style={{ width: '16rem' }}>
                <option value="">Semua periode</option>
                {(periode.data?.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nama_periode} ({p.tahun_ajaran})
                  </option>
                ))}
              </CFormSelect>
            </div>
          )}
          <div>
            <label htmlFor="ppdb-f-status" className="form-label small mb-1">
              Status
            </label>
            <CFormSelect id="ppdb-f-status" size="sm" value={status} onChange={(e) => saring(() => setStatus(e.target.value as StatusPendaftaran | ''))} style={{ width: '12rem' }}>
              <option value="">Semua status</option>
              {PILIHAN_STATUS_PENDAFTARAN.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </CFormSelect>
          </div>
          {adaFilter && (
            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              onClick={() => {
                setCari('');
                setCariTunda('');
                setPeriodeId('');
                setStatus('');
                setHalaman(1);
              }}
            >
              Reset
            </CButton>
          )}
        </div>

        {query.isError ? (
          <div className="text-center py-4">
            <p className="text-danger">{pesanGalat(query.error)}</p>
            <CButton size="sm" color="primary" onClick={() => void query.refetch()}>
              Coba Lagi
            </CButton>
          </div>
        ) : (
          <DataTable
            kolom={kolom}
            baris={query.data?.data ?? []}
            total={query.data?.meta?.total ?? 0}
            halaman={halaman}
            batas={batas}
            cari={cari}
            loading={query.isFetching}
            placeholderCari="Nama atau nomor pendaftaran"
            kunci={(p) => p.id}
            onHalaman={setHalaman}
            onBatas={(n) => {
              setBatas(n);
              setHalaman(1);
            }}
            onCari={(q) => {
              setCari(q);
              setHalaman(1);
            }}
          />
        )}
      </PanelCard>
      {dibuka && <DetailPendaftarModal key={dibuka} id={dibuka} onTutup={() => setDibuka(null)} />}
    </>
  );
}
