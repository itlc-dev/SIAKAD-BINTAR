import { CBadge, CButton, CFormCheck, CFormInput, CFormSelect, CSpinner } from '@coreui/react';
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
import { STATUS_SISWA_LIST, TINGKAT_JENJANG, type Siswa, type StatusSiswa } from '@siakad/shared-types';
import { ambilSemua } from '../../master/semua';
import { AGAMA, type Rombel } from '../../master/tipe';
import { kunciMutasi } from '../../mutasi/components/kunci';
import { daftarSiswa, hapusSiswa, ubahStatusSiswa } from '../api';
import { HapusSiswaModal, labelStatusSiswa, UbahStatusSiswaModal, WARNA_STATUS_SISWA } from '../components/SiswaStatusHapusModal';
import { tahunMasukSah } from '../query';

interface Saring { status_siswa: string; tahun_masuk: string; tingkat: string; jenis_kelamin: string; agama: string; id_rombel: string; belum_berrombel: boolean }
const SARING_KOSONG: Saring = { status_siswa: '', tahun_masuk: '', tingkat: '', jenis_kelamin: '', agama: '', id_rombel: '', belum_berrombel: false };

/**
 * ADM-05. Baris = `Siswa` (kontrak F2-03). Kolom Rombel memakai `rombel_aktif` (rombel di semester aktif); siswa AKTIF tanpa rombel
 * diberi penanda (BUG-077). Filter PRM-08: status, tahun masuk, tingkat, rombel, jenis kelamin, agama, dan "belum berrombel".
 */
export function SiswaDaftarPage() {
  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [saring, setSaring] = useState<Saring>(SARING_KOSONG);
  const [importTampil, setImportTampil] = useState(false);
  const [dapodikTampil, setDapodikTampil] = useState(false);
  const [targetStatus, setTargetStatus] = useState<Siswa | null>(null);
  const [targetHapus, setTargetHapus] = useState<Siswa | null>(null);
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
  const tingkatJenjang = host.jenjang ? TINGKAT_JENJANG[host.jenjang] : [];
  const rombelQ = useQuery({ queryKey: [...kunci, 'rombel-saring'], queryFn: () => ambilSemua<Rombel>('/rombel'), retry: false });
  const rombelPilihan = rombelQ.data?.data ?? [];
  const query = useQuery({
    queryKey: [...kunci, { halaman, batas, cari: cariTunda, saring }],
    queryFn: () => daftarSiswa({ page: halaman, limit: batas, q: cariTunda, ...saring, tahun_masuk: tahunMasukSah(saring.tahun_masuk) }),
  });
  const ubahSaring = (patch: Partial<Saring>) => { setSaring((s) => ({ ...s, ...patch })); setHalaman(1); };

  const ubahStatus = useMutation({
    mutationFn: ({ id, status_siswa, alasan }: { id: string; status_siswa: StatusSiswa; alasan?: string }) =>
      ubahStatusSiswa(id, { status_siswa, alasan }),
    onSuccess: async (r) => {
      setTargetStatus(null);
      await qc.invalidateQueries({ queryKey: kunci });
      await qc.invalidateQueries({ queryKey: kunciMutasi() });
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'rombel'] });
      dialog.sukses(r.message || 'Status siswa berhasil diperbarui');
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server'),
  });

  const hapus = useMutation({
    mutationFn: ({ id, konfirmasi, alasan }: { id: string; konfirmasi: string; alasan?: string }) =>
      hapusSiswa(id, { konfirmasi, alasan }),
    onSuccess: async () => {
      setTargetHapus(null);
      await qc.invalidateQueries({ queryKey: kunci });
      dialog.sukses('Data berhasil dihapus');
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server'),
  });

  const kolom: Kolom<Siswa>[] = [
    { judul: 'NIS / NISN', sel: (s) => `${s.nis} / ${s.nisn ?? '-'}` },
    { judul: 'Nama Lengkap', sel: (s) => s.nama_lengkap },
    { judul: 'L/P', rata: 'tengah', sel: (s) => s.jenis_kelamin },
    { judul: 'Tahun Masuk', rata: 'kanan', sel: (s) => s.tahun_masuk ?? '-' },
    { judul: 'Status', sel: (s) => <CBadge color={WARNA_STATUS_SISWA[s.status_siswa] ?? 'secondary'}>{labelStatusSiswa(s.status_siswa)}</CBadge> },
    {
      judul: 'Rombel',
      sel: (s) => s.rombel_aktif
        ?? (s.status_siswa === 'AKTIF' && s.rombel_aktif === null ? <CBadge color="danger" title="Belum punya rombel di semester aktif: tanpa tagihan, jadwal, dan nomor peserta ujian">Belum berrombel</CBadge> : '-'),
    },
    {
      judul: 'Aksi',
      rata: 'tengah',
      sel: (s) => (
        <span className="d-inline-flex gap-1">
          <CButton size="sm" color="info" variant="outline" onClick={() => void navigate(`/admin/siswa/${s.id}`)}>Lihat</CButton>
          {bolehUbah && (
            <>
              <CButton size="sm" color="warning" variant="outline" onClick={() => void navigate(`/admin/siswa/${s.id}/ubah`)}>Edit</CButton>
              <CButton size="sm" color="secondary" variant="outline" onClick={() => setTargetStatus(s)}>Status</CButton>
              <CButton size="sm" color="danger" disabled={hapus.isPending} onClick={() => setTargetHapus(s)}>Hapus</CButton>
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
            <div className="d-flex flex-wrap gap-2 align-items-end mb-3">
              <CFormSelect size="sm" style={{ width: 'auto' }} aria-label="Status" value={saring.status_siswa} onChange={(e) => ubahSaring({ status_siswa: e.target.value })}>
                <option value="">Semua status</option>
                {STATUS_SISWA_LIST.map((x) => <option key={x} value={x}>{labelStatusSiswa(x)}</option>)}
              </CFormSelect>
              <CFormSelect size="sm" style={{ width: 'auto' }} aria-label="Tingkat" value={saring.tingkat} onChange={(e) => ubahSaring({ tingkat: e.target.value })}>
                <option value="">Semua tingkat</option>
                {tingkatJenjang.map((x) => <option key={x} value={x}>Tingkat {x}</option>)}
              </CFormSelect>
              <CFormSelect size="sm" style={{ width: 'auto', maxWidth: 200 }} aria-label="Rombel" value={saring.id_rombel} onChange={(e) => ubahSaring({ id_rombel: e.target.value })}>
                <option value="">Semua rombel</option>
                {rombelPilihan.map((r) => <option key={r.id} value={r.id}>{r.nama_rombel}</option>)}
              </CFormSelect>
              <CFormSelect size="sm" style={{ width: 'auto' }} aria-label="Jenis kelamin" value={saring.jenis_kelamin} onChange={(e) => ubahSaring({ jenis_kelamin: e.target.value })}>
                <option value="">L dan P</option>
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </CFormSelect>
              <CFormSelect size="sm" style={{ width: 'auto' }} aria-label="Agama" value={saring.agama} onChange={(e) => ubahSaring({ agama: e.target.value })}>
                <option value="">Semua agama</option>
                {AGAMA.map((x) => <option key={x} value={x}>{x.charAt(0) + x.slice(1).toLowerCase()}</option>)}
              </CFormSelect>
              <CFormInput size="sm" style={{ width: 130 }} inputMode="numeric" maxLength={4} placeholder="Tahun masuk" aria-label="Tahun masuk" value={saring.tahun_masuk}
                onChange={(e) => ubahSaring({ tahun_masuk: e.target.value.replace(/\D/g, '') })} />
              <CFormCheck id="saring-belum-berrombel" label="Belum berrombel semester ini" checked={saring.belum_berrombel} onChange={(e) => ubahSaring({ belum_berrombel: e.target.checked })} />
              {JSON.stringify(saring) !== JSON.stringify(SARING_KOSONG) && <CButton size="sm" color="secondary" variant="outline" onClick={() => ubahSaring(SARING_KOSONG)}>Reset filter</CButton>}
            </div>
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
      <UbahStatusSiswaModal
        siswa={targetStatus}
        pending={ubahStatus.isPending}
        onSimpan={(status_siswa, alasan) => targetStatus && ubahStatus.mutate({ id: targetStatus.id, status_siswa, alasan })}
        onTutup={() => setTargetStatus(null)}
      />
      <HapusSiswaModal
        siswa={targetHapus}
        pending={hapus.isPending}
        onHapus={(konfirmasi, alasan) => targetHapus && hapus.mutate({ id: targetHapus.id, konfirmasi, alasan })}
        onUbahStatus={() => {
          const s = targetHapus;
          setTargetHapus(null);
          if (s) setTargetStatus(s);
        }}
        onTutup={() => setTargetHapus(null)}
      />
    </>
  );
}
