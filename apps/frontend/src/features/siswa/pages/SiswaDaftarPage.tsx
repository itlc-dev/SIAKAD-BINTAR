import { CBadge, CButton, CSpinner } from '@coreui/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { host } from '../../../app/host';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { daftarSiswa, type SiswaBaris } from '../api';

const WARNA_STATUS = { AKTIF: 'success', LULUS: 'info', PINDAH: 'warning' } as const;

/** ADM-05. SEMENTARA: bentuk respons `/siswa` menunggu F2-03 (mock MSW). */
export function SiswaDaftarPage() {
  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');

  // Debounce 300 ms (PLAN §7.5).
  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const query = useQuery({
    queryKey: [host.jenjang ?? 'YAYASAN', 'siswa', { halaman, batas, cari: cariTunda }],
    queryFn: () => daftarSiswa({ page: halaman, limit: batas, search: cariTunda }),
  });

  const kolom: Kolom<SiswaBaris>[] = [
    { judul: 'NIS / NISN', sel: (s) => `${s.nis} / ${s.nisn}` },
    { judul: 'Nama Lengkap', sel: (s) => <a href="#">{s.nama_lengkap}</a> },
    { judul: 'L/P', rata: 'tengah', sel: (s) => s.jenis_kelamin },
    { judul: 'Rombel', sel: (s) => s.rombel },
    { judul: 'Tahun Masuk', rata: 'kanan', sel: (s) => s.tahun_masuk },
    { judul: 'Status', sel: (s) => <CBadge color={WARNA_STATUS[s.status_siswa]}>{s.status_siswa}</CBadge> },
    { judul: 'Akun', rata: 'tengah', sel: (s) => (s.punya_akun ? 'Sudah' : 'Belum') },
    {
      judul: 'Aksi',
      rata: 'tengah',
      sel: () => (
        <>
          <CButton size="sm" color="primary" className="me-1">Ubah</CButton>
          <CButton size="sm" color="danger">Hapus</CButton>
        </>
      ),
    },
  ];

  return (
    <>
      <h4 className="mb-3">Daftar Siswa</h4>
      <PanelCard
        judul="Data Siswa"
        aksi={
          <>
            <CButton size="sm" color="primary">+ Tambah</CButton>
            <CButton size="sm" color="secondary" variant="outline">Import Excel</CButton>
          </>
        }
      >
        {query.isError ? (
          <div className="text-center py-4">
            <p>{query.error instanceof ApiError ? query.error.message : 'Terjadi kesalahan pada server'}</p>
            <CButton size="sm" color="primary" onClick={() => void query.refetch()}>Coba Lagi</CButton>
          </div>
        ) : (
          <>
            {query.isFetching && <CSpinner size="sm" className="mb-2" />}
            <DataTable
              kolom={kolom}
              baris={query.data?.data ?? []}
              total={query.data?.meta?.total ?? 0}
              halaman={halaman}
              batas={batas}
              cari={cari}
              loading={query.isFetching}
              kunci={(s) => s.id}
              onHalaman={setHalaman}
              onBatas={(n) => { setBatas(n); setHalaman(1); }}
              onCari={(q) => { setCari(q); setHalaman(1); }}
            />
          </>
        )}
      </PanelCard>
    </>
  );
}
