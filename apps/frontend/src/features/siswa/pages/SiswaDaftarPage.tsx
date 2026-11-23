import { CBadge, CButton, CSpinner } from '@coreui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { host } from '../../../app/host';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { ImportWizard } from '../../../components/ui/ImportWizard';
import { IMPORT_SISWA, IMPORT_SISWA_DAPODIK } from '../../master/import-jenis';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { hasRole } from '../../../lib/access';
import { useSesi } from '../../auth/sesi';
import type { Siswa } from '@siakad/shared-types';
import { daftarSiswa, hapusSiswa } from '../api';

const WARNA_STATUS: Record<string, string> = { AKTIF: 'success', LULUS: 'info', PINDAH: 'warning', KELUAR: 'secondary' };

/**
 * ADM-05. Baris = `Siswa` (kontrak F2-03). Kolom Rombel dan Akun tidak ada: `GET /siswa` tidak mengirim keduanya (BUG-003).
 * Menampilkannya butuh usulan perubahan kontrak ke pemilik modul `siswa`.
 */
export function SiswaDaftarPage() {
  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [importTampil, setImportTampil] = useState(false);
  const [dapodikTampil, setDapodikTampil] = useState(false);
  const navigate = useNavigate();
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);

  // Tombol aksi dicek terhadap role endpoint aksinya, bukan role halaman (PLAN §5.3): tambah/hapus hanya AJ dan TU.
  const bolehUbah = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'STAF_TU'], host.jenjang);

  // Import siswa hanya AJ (ADM-05).
  const bolehImport = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);

  // Debounce 300 ms (PLAN §7.5).
  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const kunci = [host.jenjang ?? 'YAYASAN', 'siswa'] as const;
  const query = useQuery({
    queryKey: [...kunci, { halaman, batas, cari: cariTunda }],
    queryFn: () => daftarSiswa({ page: halaman, limit: batas, q: cariTunda }),
  });

  const hapus = useMutation({
    mutationFn: (id: string) => hapusSiswa(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: kunci });
      dialog.sukses('Data berhasil dihapus');
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server'),
  });

  async function konfirmasiHapus(s: Siswa) {
    const ya = await dialog.konfirmasi({ pesan: `Siswa ${s.nama_lengkap} tidak akan tampil lagi. NISN tetap tercatat.` });
    if (ya) hapus.mutate(s.id);
  }

  const kolom: Kolom<Siswa>[] = [
    { judul: 'NIS / NISN', sel: (s) => `${s.nis} / ${s.nisn ?? '-'}` },
    { judul: 'Nama Lengkap', sel: (s) => s.nama_lengkap },
    { judul: 'L/P', rata: 'tengah', sel: (s) => s.jenis_kelamin },
    { judul: 'Tahun Masuk', rata: 'kanan', sel: (s) => s.tahun_masuk ?? '-' },
    { judul: 'Status', sel: (s) => <CBadge color={WARNA_STATUS[s.status_siswa] ?? 'secondary'}>{s.status_siswa}</CBadge> },
    {
      judul: 'Aksi',
      rata: 'tengah',
      sel: (s) => (
        <span className="d-inline-flex gap-1">
          <CButton size="sm" color="info" variant="outline" onClick={() => void navigate(`/admin/siswa/${s.id}`)}>Lihat</CButton>
          {bolehUbah && (
            <>
              <CButton size="sm" color="warning" variant="outline" onClick={() => void navigate(`/admin/siswa/${s.id}/ubah`)}>Edit</CButton>
              <CButton size="sm" color="danger" disabled={hapus.isPending} onClick={() => void konfirmasiHapus(s)}>Hapus</CButton>
            </>
          )}
        </span>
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
              <CButton size="sm" color="primary" onClick={() => void navigate('/admin/siswa/baru')}>+ Tambah</CButton>
              {bolehImport && <CButton size="sm" color="secondary" variant="outline" onClick={() => setImportTampil(true)}>Import</CButton>}
              {bolehImport && <CButton size="sm" color="secondary" variant="outline" onClick={() => setDapodikTampil(true)}>Import Dapodik</CButton>}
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
      <ImportWizard tampil={importTampil} onTutup={() => setImportTampil(false)} jenis={IMPORT_SISWA} onSelesai={() => void qc.invalidateQueries({ queryKey: kunci })} />
      <ImportWizard tampil={dapodikTampil} onTutup={() => setDapodikTampil(false)} jenis={IMPORT_SISWA_DAPODIK} onSelesai={() => void qc.invalidateQueries({ queryKey: kunci })} />
    </>
  );
}
