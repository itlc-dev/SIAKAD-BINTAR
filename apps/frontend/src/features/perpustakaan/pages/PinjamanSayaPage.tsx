import { CBadge, CButton, CFormSelect } from '@coreui/react';
import type { PeminjamanItem, StatusPeminjaman } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { hariIni, tanggalIndonesia } from '../../../lib/format';
import { rupiah } from '../../keuangan/keuangan';
import { peminjamanSaya } from '../api';
import { kunciPustaka } from '../components/kunci';
import { adalahDenda, keteranganJatuhTempo, LABEL_STATUS_PINJAM, PILIHAN_STATUS_PINJAM, WARNA_STATUS_PINJAM } from '../perpustakaan';
import { KatalogPage } from './DaftarBukuPage';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/** Pinjaman Saya: buku yang sedang dan pernah dipinjam pengguna, lengkap dengan jatuh tempo dan estimasi denda. */
export function PinjamanSayaPage() {
  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [status, setStatus] = useState<StatusPeminjaman | ''>('');
  const hari = hariIni();

  const query = useQuery({
    queryKey: [...kunciPustaka(), 'saya', { halaman, batas, status }],
    queryFn: () => peminjamanSaya({ page: halaman, limit: batas, ...(status ? { status } : {}) }),
  });
  const baris = query.data?.data ?? [];
  const totalDenda = baris.reduce((n, p) => n + (p.status_peminjaman === 'DIKEMBALIKAN' ? p.denda : p.estimasi_denda), 0);

  const kolom: Kolom<PeminjamanItem>[] = [
    {
      judul: 'Buku',
      sel: (p) => (
        <div>
          <div className="fw-medium">{p.judul_buku}</div>
          <small className="text-body-secondary">{p.kode_eksemplar}</small>
        </div>
      ),
    },
    { judul: 'Dipinjam', lebar: '9rem', sel: (p) => tanggalIndonesia(p.tgl_pinjam) },
    {
      judul: 'Batas kembali',
      lebar: '11rem',
      sel: (p) => {
        const ket = keteranganJatuhTempo(p, hari);
        return (
          <div>
            <div>{tanggalIndonesia(p.tgl_wajib_kembali)}</div>
            {ket && <small className={p.hari_terlambat > 0 ? 'text-danger' : 'text-body-secondary'}>{ket}</small>}
          </div>
        );
      },
    },
    { judul: 'Dikembalikan', lebar: '9rem', sel: (p) => (p.tgl_kembali ? tanggalIndonesia(p.tgl_kembali) : '-') },
    { judul: 'Status', lebar: '9rem', sel: (p) => <CBadge color={WARNA_STATUS_PINJAM[p.status_peminjaman]}>{LABEL_STATUS_PINJAM[p.status_peminjaman]}</CBadge> },
    {
      judul: 'Denda',
      lebar: '8rem',
      rata: 'kanan',
      sel: (p) => (adalahDenda(p) ? rupiah(p.status_peminjaman === 'DIKEMBALIKAN' ? p.denda : p.estimasi_denda) : '-'),
    },
  ];

  return (
    <PanelCard judul="Pinjaman Saya">
      <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
        <div>
          <label htmlFor="pus-saya-status" className="form-label small mb-1">
            Status
          </label>
          <CFormSelect
            id="pus-saya-status"
            size="sm"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as StatusPeminjaman | '');
              setHalaman(1);
            }}
            style={{ width: '12rem' }}
          >
            <option value="">Semua status</option>
            {PILIHAN_STATUS_PINJAM.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </CFormSelect>
        </div>
        {totalDenda > 0 && <CBadge color="danger" className="fs-6">Denda: {rupiah(totalDenda)}</CBadge>}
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
          baris={baris}
          total={query.data?.meta?.total ?? 0}
          halaman={halaman}
          batas={batas}
          cari=""
          tanpaCari
          loading={query.isFetching}
          kunci={(p) => p.id}
          onHalaman={setHalaman}
          onBatas={(n) => {
            setBatas(n);
            setHalaman(1);
          }}
          onCari={() => undefined}
        />
      )}
    </PanelCard>
  );
}

/** SO-07 · Perpustakaan (portal siswa): katalog dan pinjaman saya dalam satu halaman. */
export function PerpustakaanSayaPage() {
  const [tab, setTab] = useState<'katalog' | 'pinjaman'>('katalog');
  return (
    <>
      <ul className="nav nav-tabs mb-3" role="tablist">
        {(['katalog', 'pinjaman'] as const).map((t) => (
          <li key={t} className="nav-item" role="presentation">
            <button type="button" role="tab" aria-selected={tab === t} className={`nav-link ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
              {t === 'katalog' ? 'Katalog' : 'Pinjaman Saya'}
            </button>
          </li>
        ))}
      </ul>
      {tab === 'katalog' ? <KatalogPage /> : <PinjamanSayaPage />}
    </>
  );
}
