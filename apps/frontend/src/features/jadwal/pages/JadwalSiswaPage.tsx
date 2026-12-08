import { CAlert, CBadge, CButton, CButtonGroup, CCard, CCardBody, CCol, CFormSelect, CRow, CSpinner } from '@coreui/react';
import { labelSemester, type JadwalSaya } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { host } from '../../../app/host';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { daftarSemester } from '../../kelas/api';
import { useAnakOrtu } from '../../orang-tua/AnakOrtuContext';
import { jadwalSaya } from '../api';
import { RingkasanBebanPanel } from '../components/RingkasanBebanPanel';
import { daftarHari, rentangJam, sedangBerlangsung, sekarangWib, susunGrid } from '../grid';
import { GridJadwal } from './GridJadwal';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const SINGKAT: Record<number, string> = { 1: 'Sen', 2: 'Sel', 3: 'Rab', 4: 'Kam', 5: 'Jum', 6: 'Sab' };

function DaftarSatuHari({ data, hari, kini }: { data: JadwalSaya; hari: number; kini: { hari: number; jam: string } }) {
  const isi = daftarHari(data.slot, data.jadwal, hari);
  if (isi.length === 0) return <p className="text-body-secondary mb-0">Tidak ada pelajaran.</p>;
  return (
    <>
      {isi.map(({ slot, isi: j }) => slot.jenis === 'ISTIRAHAT' ? (
        <div key={slot.id} className="text-center small text-body-secondary border-top border-bottom py-1 my-2" title={rentangJam(slot)}>
          Istirahat · {rentangJam(slot)}
        </div>
      ) : (
        <div key={slot.id} className="py-2 border-bottom">
          <div className="d-flex justify-content-between">
            <span><strong>{rentangJam(slot)}</strong> · {j?.nama_mapel ?? <span className="text-body-secondary">kosong</span>}</span>
            {j && sedangBerlangsung(j, kini) && <CBadge color="success">Sekarang</CBadge>}
          </div>
          {j && <div className="small text-body-secondary">{j.nama_guru} · {j.nama_ruangan ?? 'Ruang belum ditentukan'}</div>}
        </div>
      ))}
    </>
  );
}

/**
 * SO-10 Jadwal Pelajaran Siswa & Orang Tua (UX-06).
 * Tata letak penuh identik dengan Jadwal Pelajaran Admin: dropdown semester, GridJadwal, dan RingkasanBebanPanel.
 */
export function JadwalSiswaPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const { idSiswaAktif, siap } = useAnakOrtu();
  const kini = sekarangWib();
  const [pilihSemester, setPilihSemester] = useState('');
  const [modeHarian, setModeHarian] = useState(false);
  const [hari, setHari] = useState(kini.hari <= 6 ? kini.hari : 1);

  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const semester = useMemo(() => semQ.data?.data ?? [], [semQ.data]);
  const semTerpilih = semester.find((s) => s.id === (pilihSemester || undefined));

  const q = useQuery({
    queryKey: [jenjang, 'jadwal', 'saya', idSiswaAktif ?? 'saya', pilihSemester],
    queryFn: () => jadwalSaya({
      ...(idSiswaAktif ? { id_siswa: idSiswaAktif } : {}),
      ...(pilihSemester ? { id_semester: pilihSemester } : {}),
    }),
    enabled: siap,
  });
  const data = q.data?.data;
  const grid = useMemo(() => susunGrid(data?.slot ?? []), [data]);
  const hariSekolah = data ? [...new Set(data.slot.map((s) => s.hari))].sort((a, b) => a - b) : [];
  const semAktifObj = semester.find((s) => s.is_active) ?? null;
  const sedangLihatNonAktif = Boolean(semTerpilih && !semTerpilih.is_active);

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h4 className="mb-0">Jadwal Pelajaran</h4>
          {data?.rombel && (
            <div className="small text-body-secondary mt-1">
              Rombel <CBadge color="primary">{data.rombel.nama_rombel}</CBadge> · {data.nama_semester}
            </div>
          )}
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2 d-print-none">
          {semester.length > 0 && (
            <label className="d-flex align-items-center gap-2 small mb-0">
              Semester:
              <CFormSelect
                size="sm"
                aria-label="Pilih semester"
                value={pilihSemester || data?.id_semester || semAktifObj?.id || ''}
                onChange={(e) => setPilihSemester(e.target.value)}
                style={{ width: 'auto' }}
              >
                {semester.map((s) => (
                  <option key={s.id} value={s.id}>{labelSemester(s)}{s.is_active ? ' (aktif)' : ''}</option>
                ))}
              </CFormSelect>
            </label>
          )}
          <CButton size="sm" color="secondary" variant="outline" onClick={() => setModeHarian((v) => !v)}>
            {modeHarian ? 'Tampilan Grid Seminggu' : 'Tampilan Per Hari'}
          </CButton>
          {data && data.jadwal.length > 0 && (
            <CButton size="sm" color="secondary" variant="outline" onClick={() => window.print()}>
              Cetak
            </CButton>
          )}
        </div>
      </div>

      {sedangLihatNonAktif && semTerpilih && (
        <CAlert color="warning" className="py-2 small d-print-none">
          Menampilkan arsip jadwal untuk <strong>{labelSemester(semTerpilih)}</strong> (bukan semester aktif).
          {semAktifObj && (
            <CButton size="sm" color="link" className="py-0 ms-2" onClick={() => setPilihSemester(semAktifObj.id)}>
              Kembali ke semester aktif
            </CButton>
          )}
        </CAlert>
      )}

      {siap && q.isLoading ? (
        <CSpinner size="sm" />
      ) : q.isError ? (
        <CAlert color="danger">{pesanGalat(q.error)}</CAlert>
      ) : !data ? null : data.jadwal.length === 0 ? (
        <CCard><CCardBody>Jadwal belum disusun untuk semester ini. Hubungi pihak sekolah.</CCardBody></CCard>
      ) : modeHarian ? (
        <CCard>
          <CCardBody>
            <div className="mb-3">
              <CButtonGroup size="sm" role="group" aria-label="Pilih hari">
                {hariSekolah.map((h) => (
                  <CButton key={h} color="primary" variant={h === hari ? undefined : 'outline'} onClick={() => setHari(h)}>
                    {SINGKAT[h] ?? h}
                  </CButton>
                ))}
              </CButtonGroup>
            </div>
            <DaftarSatuHari data={data} hari={hari} kini={kini} />
          </CCardBody>
        </CCard>
      ) : (
        <CRow className="g-3">
          <CCol lg={9}>
            <PanelCard judul={`Jadwal ${data.rombel?.nama_rombel ?? ''} · ${data.jadwal.length} jam pelajaran`}>
              <GridJadwal grid={grid} jadwal={data.jadwal} sudut="rombel" sorot={(j) => !sedangLihatNonAktif && sedangBerlangsung(j, kini)} />
            </PanelCard>
          </CCol>
          <CCol lg={3} className="d-print-none">
            <RingkasanBebanPanel jadwal={data.jadwal} mode="siswa" />
          </CCol>
        </CRow>
      )}
    </>
  );
}
