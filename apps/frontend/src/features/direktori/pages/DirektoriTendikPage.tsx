import { CBadge, CButton, CFormInput, CFormSelect, CSpinner } from '@coreui/react';
import type { DirektoriTendikItem, JenisTendik } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { host } from '../../../app/host';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { daftarDirektoriTendik } from '../api';
import {
  adaFilterAktif,
  FILTER_AWAL,
  keQueryDirektori,
  keteranganTendik,
  LABEL_JENIS_TENDIK,
  MAKS_CARI,
  ringkasMapel,
  WARNA_JENIS_TENDIK,
  type FilterDirektori,
} from '../direktori';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * Direktori Tendik (R8 / N11, F3-13): pencarian data umum guru dan staf unit (nama, jabatan, bagian, mata pelajaran).
 * Hanya baca; tanpa data pribadi (NIP, NUPTK, kontak) karena endpoint memang tidak mengembalikannya.
 */
export function DirektoriTendikPage() {
  const [filter, setFilter] = useState<FilterDirektori>(FILTER_AWAL);
  // Kotak cari ditunda 300 ms agar tidak memanggil server pada tiap ketukan.
  const [cariTunda, setCariTunda] = useState('');
  const [jabatanTunda, setJabatanTunda] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(filter.cari), 300);
    return () => clearTimeout(t);
  }, [filter.cari]);
  useEffect(() => {
    const t = setTimeout(() => setJabatanTunda(filter.jabatan), 300);
    return () => clearTimeout(t);
  }, [filter.jabatan]);

  const filterKirim: FilterDirektori = { ...filter, cari: cariTunda, jabatan: jabatanTunda };
  const query = useQuery({
    queryKey: [host.jenjang ?? 'YAYASAN', 'direktori-tendik', filterKirim],
    queryFn: () => daftarDirektoriTendik(keQueryDirektori(filterKirim)),
  });

  const ubahFilter = (sebagian: Partial<FilterDirektori>) => setFilter((f) => ({ ...f, halaman: 1, ...sebagian }));

  const kolom: Kolom<DirektoriTendikItem>[] = [
    {
      judul: 'Nama',
      sel: (t) => (
        <div>
          <div className="fw-medium">{t.nama_lengkap}</div>
          <small className="text-body-secondary">{keteranganTendik(t)}</small>
        </div>
      ),
    },
    {
      judul: 'Jenis',
      lebar: '6rem',
      sel: (t) => <CBadge color={WARNA_JENIS_TENDIK[t.jenis]}>{LABEL_JENIS_TENDIK[t.jenis]}</CBadge>,
    },
    { judul: 'Mata Pelajaran', sel: (t) => ringkasMapel(t) },
    { judul: 'Unit', lebar: '6rem', rata: 'tengah', sel: (t) => t.jenjang },
  ];

  return (
    <PanelCard judul="Direktori Tendik">
      <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
        <div>
          <label htmlFor="dir-jenis" className="form-label small mb-1">
            Jenis
          </label>
          <CFormSelect
            id="dir-jenis"
            size="sm"
            value={filter.jenis}
            onChange={(e) => ubahFilter({ jenis: e.target.value as JenisTendik | '' })}
            style={{ width: '9rem' }}
          >
            <option value="">Guru & staf</option>
            <option value="GURU">Guru</option>
            <option value="STAF">Staf</option>
          </CFormSelect>
        </div>
        <div>
          <label htmlFor="dir-jabatan" className="form-label small mb-1">
            Jabatan
          </label>
          <CFormInput
            id="dir-jabatan"
            size="sm"
            maxLength={MAKS_CARI}
            placeholder="Mis. Wali Kelas"
            value={filter.jabatan}
            onChange={(e) => ubahFilter({ jabatan: e.target.value })}
            style={{ width: '12rem' }}
          />
        </div>
        {adaFilterAktif(filter) && (
          <CButton size="sm" color="secondary" variant="outline" onClick={() => setFilter({ ...FILTER_AWAL, batas: filter.batas })}>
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
        <>
          {query.isFetching && <CSpinner size="sm" className="mb-2" />}
          <DataTable
            kolom={kolom}
            baris={query.data?.data ?? []}
            total={query.data?.meta?.total ?? 0}
            halaman={filter.halaman}
            batas={filter.batas}
            cari={filter.cari}
            loading={query.isFetching}
            placeholderCari="Nama, jabatan, bagian, atau mata pelajaran"
            kunci={(t) => `${t.jenis}-${t.id}`}
            onHalaman={(halaman) => setFilter((f) => ({ ...f, halaman }))}
            onBatas={(batas) => ubahFilter({ batas })}
            onCari={(cari) => ubahFilter({ cari })}
          />
        </>
      )}
    </PanelCard>
  );
}
