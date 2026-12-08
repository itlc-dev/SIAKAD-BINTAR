import { CAlert, CBadge, CButton, CCol, CFormSelect, CListGroup, CListGroupItem, CRow, CSpinner } from '@coreui/react';
import { labelSemester } from '@siakad/shared-types';
import { cilBook, cilCalendarCheck, cilClock, cilSpreadsheet } from '@coreui/icons';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { PanelCard } from '../../../components/ui/PanelCard';
import { StatCard } from '../../../components/ui/StatCard';
import { ApiError } from '../../../lib/api-client';
import { daftarSemester } from '../../kelas/api';
import { jadwalSaya } from '../api';
import { RingkasanBebanPanel } from '../components/RingkasanBebanPanel';
import { daftarHari, namaHari, rentangJam, sedangBerlangsung, sekarangWib, susunGrid } from '../grid';
import { ringkasanMengajar, tampilanJamBerikutnya } from '../ringkasan-guru';
import { GridJadwal } from './GridJadwal';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-44 Jadwal Saya (GM, WLK) - disamakan dengan tata letak Jadwal Pelajaran Admin (UX-06):
 * toolbar semester + pintasan Wali Kelas + Cetak, lalu 9 kolom GridJadwal dan 3 kolom RingkasanBebanPanel + Hari Ini.
 */
export function JadwalSayaGuruPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const [pilihSemester, setPilihSemester] = useState('');
  const kini = sekarangWib();
  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const semester = useMemo(() => semQ.data?.data ?? [], [semQ.data]);
  const semAktifObj = semester.find((s) => s.is_active) ?? null;
  const semTerpilih = semester.find((s) => s.id === (pilihSemester || undefined)) ?? null;
  const sedangLihatNonAktif = Boolean(semTerpilih && !semTerpilih.is_active);

  const sayaQ = useQuery({
    queryKey: [jenjang, 'jadwal', 'saya', pilihSemester],
    queryFn: () => jadwalSaya(pilihSemester ? { id_semester: pilihSemester } : {}),
  });
  const data = sayaQ.data?.data;
  const grid = useMemo(() => susunGrid(data?.slot ?? []), [data]);
  const hariIni = data ? daftarHari(data.slot, data.jadwal, kini.hari) : [];
  const ringkas = ringkasanMengajar(data?.jadwal ?? [], kini);
  const berikut = tampilanJamBerikutnya(ringkas.berikutnya);

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h4 className="mb-0">Jadwal Saya</h4>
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
                {semester.map((s) => <option key={s.id} value={s.id}>{labelSemester(s)}{s.is_active ? ' (aktif)' : ''}</option>)}
              </CFormSelect>
            </label>
          )}
          {data && data.rombel_wali.length > 0 && (
            <CButton as={Link} to={`/admin/absensi?id_rombel=${data.rombel_wali[0]!.id}`} size="sm" color="primary" variant="outline">
              Absensi {data.rombel_wali[0]!.nama_rombel}
            </CButton>
          )}
          {data && data.jadwal.length > 0 && (
            <CButton size="sm" color="secondary" variant="outline" onClick={() => window.print()}>
              Cetak
            </CButton>
          )}
        </div>
      </div>

      {sedangLihatNonAktif && semTerpilih && (
        <CAlert color="warning" className="py-2 small d-print-none">
          Menampilkan arsip jadwal mengajar untuk <strong>{labelSemester(semTerpilih)}</strong> (bukan semester aktif).
          {semAktifObj && (
            <CButton size="sm" color="link" className="py-0 ms-2" onClick={() => setPilihSemester(semAktifObj.id)}>
              Kembali ke semester aktif
            </CButton>
          )}
        </CAlert>
      )}

      {sayaQ.isLoading ? <CSpinner size="sm" /> : sayaQ.isError ? <CAlert color="danger">{pesanGalat(sayaQ.error)}</CAlert> : data && data.jadwal.length === 0 ? (
        <PanelCard judul="Jadwal mengajar">
          <p className="mb-0">Belum ada kelas yang diampu pada semester ini. Hubungi Wakil Kepala Sekolah bidang kurikulum.</p>
        </PanelCard>
      ) : data ? (
        <>
          <CRow className="g-3 mb-3 d-print-none">
            <CCol sm={6} lg={3}>
              <StatCard label={berikut.label} nilai={berikut.nilai} satuan={berikut.satuan} warna={berikut.warna} ikon={cilClock} />
            </CCol>
            <CCol sm={6} lg={3}>
              <StatCard
                label="Jam hari ini"
                nilai={ringkas.jamHariIni}
                satuan={ringkas.jamHariIni > 0 ? `JP · ${ringkas.menitHariIni} menit` : 'Tidak ada jadwal'}
                warna="info"
                ikon={cilCalendarCheck}
              />
            </CCol>
            <CCol sm={6} lg={3}>
              <StatCard
                label="Beban per minggu"
                nilai={ringkas.jamMinggu}
                satuan={`JP · ${ringkas.menitMinggu} menit`}
                warna="warning"
                ikon={cilSpreadsheet}
              />
            </CCol>
            <CCol sm={6} lg={3}>
              <StatCard
                label="Mapel & rombel"
                nilai={`${ringkas.jumlahMapel} / ${ringkas.jumlahRombel}`}
                satuan="mapel · rombel"
                warna="success"
                ikon={cilBook}
              />
            </CCol>
          </CRow>

          <CRow className="g-3">
            <CCol lg={9}>
              <PanelCard judul={`Jadwal Mengajar · ${data.jadwal.length} jam pelajaran`}>
                <GridJadwal grid={grid} jadwal={data.jadwal} sudut="guru" sorot={(j) => !sedangLihatNonAktif && sedangBerlangsung(j, kini)} />
              </PanelCard>
            </CCol>
            <CCol lg={3} className="d-print-none d-flex flex-column gap-3">
              <RingkasanBebanPanel jadwal={data.jadwal} mode="guru" />
              <PanelCard judul={`Hari Ini · ${namaHari(kini.hari)}`}>
                {hariIni.length === 0 ? (
                  <p className="small text-body-secondary mb-0">Tidak ada jadwal mengajar hari ini.</p>
                ) : (
                  <CListGroup flush className="small">
                    {hariIni.map(({ slot, isi }) => slot.jenis === 'ISTIRAHAT' ? (
                      <CListGroupItem key={slot.id} className="px-0 py-1 text-body-secondary">
                        Istirahat ({rentangJam(slot)})
                      </CListGroupItem>
                    ) : (
                      <CListGroupItem key={slot.id} className="px-0 py-2">
                        <div className="d-flex justify-content-between align-items-center gap-1">
                          <strong>{rentangJam(slot)}</strong>
                          {isi && !sedangLihatNonAktif && sedangBerlangsung(isi, kini) && <CBadge color="success">Sekarang</CBadge>}
                        </div>
                        <div className="text-body-secondary">
                          {isi ? `${isi.nama_mapel} · ${isi.nama_rombel}` : 'Kosong'}
                        </div>
                      </CListGroupItem>
                    ))}
                  </CListGroup>
                )}
              </PanelCard>
            </CCol>
          </CRow>
        </>
      ) : null}
    </>
  );
}
