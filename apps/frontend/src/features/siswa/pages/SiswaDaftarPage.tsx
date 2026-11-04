import { CBadge, CButton } from '@coreui/react';
import { useMemo, useState } from 'react';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { PanelCard } from '../../../components/ui/PanelCard';
import { SISWA_DUMMY, type SiswaBaris } from '../../../mocks/siswa';

const WARNA_STATUS = { AKTIF: 'success', LULUS: 'info', PINDAH: 'warning' } as const;

/** Spike ADM-05. Paginasi dan pencarian dijalankan di "server" tiruan (mocks/siswa.ts). */
export function SiswaDaftarPage() {
  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');

  const { baris, total } = useMemo(() => {
    const q = cari.trim().toLowerCase();
    const cocok = q
      ? SISWA_DUMMY.filter((s) => [s.nama_lengkap, s.nis, s.nisn].some((v) => v.toLowerCase().includes(q)))
      : SISWA_DUMMY;
    return { baris: cocok.slice((halaman - 1) * batas, halaman * batas), total: cocok.length };
  }, [cari, halaman, batas]);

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
        <DataTable
          kolom={kolom}
          baris={baris}
          total={total}
          halaman={halaman}
          batas={batas}
          cari={cari}
          kunci={(s) => s.id}
          onHalaman={setHalaman}
          onBatas={(n) => { setBatas(n); setHalaman(1); }}
          onCari={(q) => { setCari(q); setHalaman(1); }}
        />
      </PanelCard>
    </>
  );
}
