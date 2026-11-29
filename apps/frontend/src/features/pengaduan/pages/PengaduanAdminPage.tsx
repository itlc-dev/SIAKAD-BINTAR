import { CBadge, CButton, CFormSelect } from '@coreui/react';
import type { PengaduanItem, PrioritasPengaduan, StatusPengaduan, TujuanPengaduan } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { host } from '../../../app/host';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { PanelCard } from '../../../components/ui/PanelCard';
import { roleDiJenjang } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import { daftarPengaduan } from '../api';
import { DetailPengaduanModal, kunciPengaduan } from '../components/DetailPengaduanModal';
import {
  labelJenis,
  LABEL_PRIORITAS,
  LABEL_STATUS,
  LABEL_TUJUAN,
  namaPelapor,
  PILIHAN_PRIORITAS,
  PILIHAN_STATUS,
  PILIHAN_TUJUAN,
  WARNA_PRIORITAS,
  WARNA_STATUS,
} from '../pengaduan';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * ADM-39 · Pengaduan Masuk (R12 / N8). Guru BK (tujuan BK), admin unit (BK dan Admin), dan kepala sekolah (hanya baca).
 * Daftar disaring server menurut peran; pengaduan anonim tidak membawa identitas pelapor.
 */
export function PengaduanAdminPage() {
  const me = useSesi((s) => s.me);
  const roles = me ? roleDiJenjang(me.roles, host.jenjang).map((r) => r.role) : [];

  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [status, setStatus] = useState<StatusPengaduan | ''>('');
  const [tujuan, setTujuan] = useState<TujuanPengaduan | ''>('');
  const [prioritas, setPrioritas] = useState<PrioritasPengaduan | ''>('');
  const [dibuka, setDibuka] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const query = useQuery({
    queryKey: [...kunciPengaduan(), 'admin', { halaman, batas, q: cariTunda, status, tujuan, prioritas }],
    queryFn: () =>
      daftarPengaduan({
        page: halaman,
        limit: batas,
        ...(cariTunda ? { q: cariTunda } : {}),
        ...(status ? { status } : {}),
        ...(tujuan ? { tujuan } : {}),
        ...(prioritas ? { prioritas } : {}),
      }),
  });

  const adaFilter = cari !== '' || status !== '' || tujuan !== '' || prioritas !== '';
  const saring = (fn: () => void) => {
    fn();
    setHalaman(1);
  };

  const kolom: Kolom<PengaduanItem>[] = [
    {
      judul: 'Subjek',
      sel: (p) => (
        <div>
          <button type="button" className="btn btn-link p-0 text-start fw-medium" onClick={() => setDibuka(p.id)}>
            {p.subjek}
          </button>
          <small className="text-body-secondary d-block">
            {labelJenis(p.jenis_pengaduan)} · {p.jumlah_respon} tanggapan
          </small>
        </div>
      ),
    },
    { judul: 'Pelapor', sel: (p) => namaPelapor(p) },
    { judul: 'Tujuan', lebar: '8rem', sel: (p) => LABEL_TUJUAN[p.tujuan_pengaduan] },
    { judul: 'Prioritas', lebar: '7rem', sel: (p) => <CBadge color={WARNA_PRIORITAS[p.prioritas]}>{LABEL_PRIORITAS[p.prioritas]}</CBadge> },
    {
      judul: 'Status',
      lebar: '8rem',
      sel: (p) => (
        <span className="d-inline-flex flex-column gap-1 align-items-start">
          <CBadge color={WARNA_STATUS[p.status]}>{LABEL_STATUS[p.status]}</CBadge>
          {p.sudah_dieskalasi && <CBadge color="danger">Eskalasi</CBadge>}
        </span>
      ),
    },
    { judul: 'Masuk', lebar: '9rem', sel: (p) => tanggalIndonesia(p.created_at) },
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
      <PanelCard judul="Pengaduan Masuk">
        <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
          <div>
            <label htmlFor="adu-status" className="form-label small mb-1">
              Status
            </label>
            <CFormSelect id="adu-status" size="sm" value={status} onChange={(e) => saring(() => setStatus(e.target.value as StatusPengaduan | ''))} style={{ width: '10rem' }}>
              <option value="">Semua status</option>
              {PILIHAN_STATUS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </CFormSelect>
          </div>
          <div>
            <label htmlFor="adu-tujuan" className="form-label small mb-1">
              Tujuan
            </label>
            <CFormSelect id="adu-tujuan" size="sm" value={tujuan} onChange={(e) => saring(() => setTujuan(e.target.value as TujuanPengaduan | ''))} style={{ width: '10rem' }}>
              <option value="">Semua tujuan</option>
              {PILIHAN_TUJUAN.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </CFormSelect>
          </div>
          <div>
            <label htmlFor="adu-prioritas" className="form-label small mb-1">
              Prioritas
            </label>
            <CFormSelect id="adu-prioritas" size="sm" value={prioritas} onChange={(e) => saring(() => setPrioritas(e.target.value as PrioritasPengaduan | ''))} style={{ width: '10rem' }}>
              <option value="">Semua prioritas</option>
              {PILIHAN_PRIORITAS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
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
                setStatus('');
                setTujuan('');
                setPrioritas('');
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
            placeholderCari="Subjek atau isi pengaduan"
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

      {dibuka && <DetailPengaduanModal key={dibuka} id={dibuka} roles={roles} onTutup={() => setDibuka(null)} />}
    </>
  );
}
