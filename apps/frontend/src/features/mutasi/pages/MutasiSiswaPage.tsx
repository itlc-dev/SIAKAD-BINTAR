import { CBadge, CButton, CFormInput, CFormSelect } from '@coreui/react';
import { labelSemester, type JenisMutasi, type MutasiSiswa } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { host } from '../../../app/host';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { roleDiJenjang } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import { daftarSemester } from '../../kelas/api';
import { daftarMutasi, hapusMutasi } from '../api';
import { kunciMutasi } from '../components/kunci';
import { ModalFormMutasi } from '../components/ModalFormMutasi';
import { bolehKelolaMutasi, labelAsalTujuan, LABEL_JENIS, pesanHapusMutasi, PILIHAN_JENIS, WARNA_JENIS } from '../mutasi';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * ADM-49 · Mutasi Siswa (F3-16 / N6 / R6). Riwayat siswa masuk dan keluar unit. Admin unit dan TU mencatat, mengubah, dan
 * menghapus; kepala sekolah, WKS, Guru BK, dan wali kelas hanya membaca. Status siswa dan penempatan diubah server.
 */
export function MutasiSiswaPage() {
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const roles = me ? roleDiJenjang(me.roles, host.jenjang).map((r) => r.role) : [];
  const bolehKelola = bolehKelolaMutasi(roles);

  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [jenis, setJenis] = useState<JenisMutasi | ''>('');
  const [semesterId, setSemesterId] = useState('');
  const [dari, setDari] = useState('');
  const [sampai, setSampai] = useState('');
  const [formState, setFormState] = useState<{ mutasi?: MutasiSiswa } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), 300);
    return () => clearTimeout(t);
  }, [cari]);

  // Rentang terbalik ditolak server (422); hentikan di klien dan beri petunjuk.
  const rentangTerbalik = dari !== '' && sampai !== '' && dari > sampai;

  const semester = useQuery({ queryKey: [...kunciMutasi(), 'semester'], queryFn: daftarSemester, retry: false });

  const query = useQuery({
    queryKey: [...kunciMutasi(), 'daftar', { halaman, batas, q: cariTunda, jenis, semesterId, dari, sampai }],
    enabled: !rentangTerbalik,
    queryFn: () =>
      daftarMutasi({
        page: halaman,
        limit: batas,
        ...(cariTunda ? { q: cariTunda } : {}),
        ...(jenis ? { jenis } : {}),
        ...(semesterId ? { id_semester: semesterId } : {}),
        ...(dari ? { tanggal_dari: dari } : {}),
        ...(sampai ? { tanggal_sampai: sampai } : {}),
      }),
  });

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapusMutasi(id),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciMutasi() });
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'siswa'] });
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'rombel'] });
      dialog.sukses(pesanHapusMutasi(res.data.status_siswa_dipulihkan));
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  async function konfirmasiHapus(m: MutasiSiswa) {
    const ya = await dialog.konfirmasi({
      pesan: `Catatan mutasi ${LABEL_JENIS[m.jenis].toLowerCase()} untuk ${m.siswa.nama_lengkap} akan dihapus.${
        m.jenis === 'KELUAR' ? ' Siswa dapat diaktifkan kembali.' : ''
      } Lanjutkan?`,
      tombol: 'Ya, Hapus!',
    });
    if (ya) hapusMut.mutate(m.id);
  }

  const adaFilter = cari !== '' || jenis !== '' || semesterId !== '' || dari !== '' || sampai !== '';
  const saring = (fn: () => void) => {
    fn();
    setHalaman(1);
  };

  const kolom: Kolom<MutasiSiswa>[] = [
    { judul: 'Tanggal', lebar: '9rem', sel: (m) => tanggalIndonesia(m.tanggal) },
    {
      judul: 'Siswa',
      sel: (m) => (
        <div>
          <div className="fw-medium">{m.siswa.nama_lengkap}</div>
          <small className="text-body-secondary">
            NIS {m.siswa.nis}
            {m.semester ? ` · ${labelSemester(m.semester)}` : ''}
          </small>
        </div>
      ),
    },
    { judul: 'Jenis', lebar: '7rem', sel: (m) => <CBadge color={WARNA_JENIS[m.jenis]}>{LABEL_JENIS[m.jenis]}</CBadge> },
    { judul: 'Asal / Tujuan', sel: (m) => labelAsalTujuan(m) },
    {
      judul: 'Alasan',
      sel: (m) =>
        m.alasan ? (
          <span className="d-inline-block text-truncate" style={{ maxWidth: '16rem' }} title={m.alasan}>
            {m.alasan}
          </span>
        ) : (
          '-'
        ),
    },
    { judul: 'No. Surat', lebar: '10rem', sel: (m) => m.no_surat ?? '-' },
    ...(bolehKelola
      ? [
          {
            judul: 'Aksi',
            rata: 'tengah' as const,
            lebar: '9.5rem',
            sel: (m: MutasiSiswa) => (
              <span className="d-inline-flex gap-1">
                <CButton size="sm" color="warning" variant="outline" onClick={() => setFormState({ mutasi: m })}>
                  Ubah
                </CButton>
                <CButton size="sm" color="danger" disabled={hapusMut.isPending} onClick={() => void konfirmasiHapus(m)}>
                  Hapus
                </CButton>
              </span>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PanelCard
        judul="Mutasi Siswa"
        aksi={
          bolehKelola && (
            <CButton size="sm" color="primary" onClick={() => setFormState({})}>
              + Catat Mutasi
            </CButton>
          )
        }
      >
        <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
          <div>
            <label htmlFor="mut-f-jenis" className="form-label small mb-1">
              Jenis
            </label>
            <CFormSelect id="mut-f-jenis" size="sm" value={jenis} onChange={(e) => saring(() => setJenis(e.target.value as JenisMutasi | ''))} style={{ width: '9rem' }}>
              <option value="">Semua jenis</option>
              {PILIHAN_JENIS.map((j) => (
                <option key={j.value} value={j.value}>
                  {j.label}
                </option>
              ))}
            </CFormSelect>
          </div>
          {!semester.isError && (
            <div>
              <label htmlFor="mut-f-semester" className="form-label small mb-1">
                Semester
              </label>
              <CFormSelect id="mut-f-semester" size="sm" value={semesterId} onChange={(e) => saring(() => setSemesterId(e.target.value))} style={{ width: '15rem' }}>
                <option value="">Semua semester</option>
                {(semester.data?.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {labelSemester(s)}
                    {s.is_active ? ' (aktif)' : ''}
                  </option>
                ))}
              </CFormSelect>
            </div>
          )}
          <div>
            <label htmlFor="mut-f-dari" className="form-label small mb-1">
              Dari tanggal
            </label>
            <CFormInput id="mut-f-dari" type="date" size="sm" value={dari} max={sampai || undefined} onChange={(e) => saring(() => setDari(e.target.value))} style={{ width: '10.5rem' }} />
          </div>
          <div>
            <label htmlFor="mut-f-sampai" className="form-label small mb-1">
              Sampai tanggal
            </label>
            <CFormInput id="mut-f-sampai" type="date" size="sm" value={sampai} min={dari || undefined} onChange={(e) => saring(() => setSampai(e.target.value))} style={{ width: '10.5rem' }} />
          </div>
          {adaFilter && (
            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              onClick={() => {
                setCari('');
                setCariTunda('');
                setJenis('');
                setSemesterId('');
                setDari('');
                setSampai('');
                setHalaman(1);
              }}
            >
              Reset
            </CButton>
          )}
        </div>
        {rentangTerbalik && <p className="text-warning small mb-2">Tanggal awal tidak boleh sesudah tanggal akhir.</p>}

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
            placeholderCari="Nama, NIS/NISN, no. surat, atau sekolah"
            kunci={(m) => m.id}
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

      {formState && <ModalFormMutasi key={formState.mutasi?.id ?? 'baru'} {...(formState.mutasi ? { mutasi: formState.mutasi } : {})} onTutup={() => setFormState(null)} />}
    </>
  );
}
