import { CBadge, CButton, CSpinner } from '@coreui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { host } from '../../../app/host';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { hasRole } from '../../../lib/access';
import { useSesi } from '../../auth/sesi';
import { daftarSiswa, hapusSiswa, type SiswaBaris } from '../api';
import { SiswaFormModal } from './SiswaFormModal';

const WARNA_STATUS = { AKTIF: 'success', LULUS: 'info', PINDAH: 'warning' } as const;

/** ADM-05. SEMENTARA: bentuk respons `/siswa` menunggu F2-03 (mock MSW). */
export function SiswaDaftarPage() {
  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [formTampil, setFormTampil] = useState(false);
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);

  // Tombol aksi dicek terhadap role endpoint aksinya, bukan role halaman (PLAN §5.3): tambah/hapus hanya AJ dan TU.
  const bolehUbah = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'STAF_TU'], host.jenjang);

  // Debounce 300 ms (PLAN §7.5).
  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const kunci = [host.jenjang ?? 'YAYASAN', 'siswa'] as const;
  const query = useQuery({
    queryKey: [...kunci, { halaman, batas, cari: cariTunda }],
    queryFn: () => daftarSiswa({ page: halaman, limit: batas, search: cariTunda }),
  });

  const hapus = useMutation({
    mutationFn: (id: string) => hapusSiswa(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: kunci });
      dialog.sukses('Data berhasil dihapus');
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server'),
  });

  async function konfirmasiHapus(s: SiswaBaris) {
    const ya = await dialog.konfirmasi({ pesan: `Siswa ${s.nama_lengkap} tidak akan tampil lagi. NISN tetap tercatat.` });
    if (ya) hapus.mutate(s.id);
  }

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
      sel: (s) =>
        bolehUbah ? (
          <CButton size="sm" color="danger" disabled={hapus.isPending} onClick={() => void konfirmasiHapus(s)}>Hapus</CButton>
        ) : (
          <span className="text-body-secondary">-</span>
        ),
    },
  ];

  return (
    <>
      <h4 className="mb-3">Daftar Siswa</h4>
      <PanelCard
        judul="Data Siswa"
        aksi={
          bolehUbah && (
            <>
              <CButton size="sm" color="primary" onClick={() => setFormTampil(true)}>+ Tambah</CButton>
              <CButton size="sm" color="secondary" variant="outline" disabled>Import Excel</CButton>
            </>
          )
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
      <SiswaFormModal tampil={formTampil} onTutup={() => setFormTampil(false)} />
    </>
  );
}
