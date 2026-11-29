import { CBadge, CButton, CFormSelect } from '@coreui/react';
import { labelSemester, type JenisPrestasi, type PrestasiSiswaItem, type TingkatPrestasi } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { host } from '../../../app/host';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { roleDiJenjang } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { daftarSemester } from '../../kelas/api';
import { daftarPrestasi, hapusPrestasi } from '../api';
import { kunciPrestasi } from '../components/kunci';
import { ModalFormPrestasi } from '../components/ModalFormPrestasi';
import {
  bolehHapusPrestasi,
  bolehTulisPrestasi,
  labelSemesterPrestasi,
  labelSiswaPrestasi,
  LABEL_JENIS,
  LABEL_TINGKAT,
  PILIHAN_JENIS,
  PILIHAN_TINGKAT,
  WARNA_JENIS,
  WARNA_TINGKAT,
} from '../prestasi';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * Prestasi Siswa (N12, route `PRESTASI`). Admin unit, TU, wali kelas, dan Guru BK mencatat dan mengubah; hanya admin dan
 * TU menghapus; KS, WKS, dan guru membaca. Cakupan data (mis. wali kelas hanya rombelnya) ditentukan server.
 */
export function PrestasiPage() {
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const roles = me ? roleDiJenjang(me.roles, host.jenjang).map((r) => r.role) : [];
  const bolehTulis = bolehTulisPrestasi(roles);
  const bolehHapus = bolehHapusPrestasi(roles);

  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [jenis, setJenis] = useState<JenisPrestasi | ''>('');
  const [tingkat, setTingkat] = useState<TingkatPrestasi | ''>('');
  const [semesterId, setSemesterId] = useState('');
  const [formState, setFormState] = useState<{ item?: PrestasiSiswaItem } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const semester = useQuery({ queryKey: [...kunciPrestasi(), 'semester'], queryFn: daftarSemester, retry: false });

  const query = useQuery({
    queryKey: [...kunciPrestasi(), 'daftar', { halaman, batas, q: cariTunda, jenis, tingkat, semesterId }],
    queryFn: () =>
      daftarPrestasi({
        page: halaman,
        limit: batas,
        ...(cariTunda ? { q: cariTunda } : {}),
        ...(jenis ? { jenis } : {}),
        ...(tingkat ? { tingkat } : {}),
        ...(semesterId ? { id_semester: semesterId } : {}),
      }),
  });

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapusPrestasi(id),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciPrestasi() });
      dialog.sukses(res.message || 'Prestasi dihapus');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  async function konfirmasiHapus(p: PrestasiSiswaItem) {
    const ya = await dialog.konfirmasi({ pesan: `Prestasi "${p.nama}" milik ${p.nama_siswa} akan dihapus. Lanjutkan?`, tombol: 'Ya, Hapus!' });
    if (ya) hapusMut.mutate(p.id);
  }

  const adaFilter = cari !== '' || jenis !== '' || tingkat !== '' || semesterId !== '';
  const saring = (fn: () => void) => {
    fn();
    setHalaman(1);
  };

  const kolom: Kolom<PrestasiSiswaItem>[] = [
    {
      judul: 'Prestasi',
      sel: (p) => (
        <div>
          <div className="fw-medium">{p.nama}</div>
          {p.keterangan && (
            <small className="text-body-secondary d-block text-truncate" style={{ maxWidth: '24rem' }} title={p.keterangan}>
              {p.keterangan}
            </small>
          )}
        </div>
      ),
    },
    { judul: 'Siswa', sel: (p) => labelSiswaPrestasi(p) },
    { judul: 'Jenis', lebar: '8.5rem', sel: (p) => <CBadge color={WARNA_JENIS[p.jenis]}>{LABEL_JENIS[p.jenis]}</CBadge> },
    { judul: 'Tingkat', lebar: '9rem', sel: (p) => <CBadge color={WARNA_TINGKAT[p.tingkat]}>{LABEL_TINGKAT[p.tingkat]}</CBadge> },
    { judul: 'Semester', lebar: '13rem', sel: (p) => labelSemesterPrestasi(p) },
    ...(bolehTulis
      ? [
          {
            judul: 'Aksi',
            rata: 'tengah' as const,
            lebar: bolehHapus ? '9.5rem' : '5rem',
            sel: (p: PrestasiSiswaItem) => (
              <span className="d-inline-flex gap-1">
                <CButton size="sm" color="warning" variant="outline" onClick={() => setFormState({ item: p })}>
                  Ubah
                </CButton>
                {bolehHapus && (
                  <CButton size="sm" color="danger" disabled={hapusMut.isPending} onClick={() => void konfirmasiHapus(p)}>
                    Hapus
                  </CButton>
                )}
              </span>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PanelCard
        judul="Prestasi Siswa"
        aksi={
          bolehTulis && (
            <CButton size="sm" color="primary" onClick={() => setFormState({})}>
              + Catat Prestasi
            </CButton>
          )
        }
      >
        <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
          <div>
            <label htmlFor="pre-f-jenis" className="form-label small mb-1">
              Jenis
            </label>
            <CFormSelect id="pre-f-jenis" size="sm" value={jenis} onChange={(e) => saring(() => setJenis(e.target.value as JenisPrestasi | ''))} style={{ width: '10rem' }}>
              <option value="">Semua jenis</option>
              {PILIHAN_JENIS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </CFormSelect>
          </div>
          <div>
            <label htmlFor="pre-f-tingkat" className="form-label small mb-1">
              Tingkat
            </label>
            <CFormSelect id="pre-f-tingkat" size="sm" value={tingkat} onChange={(e) => saring(() => setTingkat(e.target.value as TingkatPrestasi | ''))} style={{ width: '11rem' }}>
              <option value="">Semua tingkat</option>
              {PILIHAN_TINGKAT.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </CFormSelect>
          </div>
          {!semester.isError && (
            <div>
              <label htmlFor="pre-f-semester" className="form-label small mb-1">
                Semester
              </label>
              <CFormSelect id="pre-f-semester" size="sm" value={semesterId} onChange={(e) => saring(() => setSemesterId(e.target.value))} style={{ width: '15rem' }}>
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
          {adaFilter && (
            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              onClick={() => {
                setCari('');
                setCariTunda('');
                setJenis('');
                setTingkat('');
                setSemesterId('');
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
            placeholderCari="Nama prestasi atau nama siswa"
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

      {formState && <ModalFormPrestasi key={formState.item?.id ?? 'baru'} {...(formState.item ? { item: formState.item } : {})} onTutup={() => setFormState(null)} />}
    </>
  );
}
