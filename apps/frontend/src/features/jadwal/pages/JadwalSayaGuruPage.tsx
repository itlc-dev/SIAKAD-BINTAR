import { CBadge, CButton, CCol, CFormSelect, CListGroup, CListGroupItem, CRow, CSpinner } from '@coreui/react';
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
import { daftarHari, namaHari, rentangJam, sedangBerlangsung, sekarangWib, susunGrid } from '../grid';
import { ringkasanMengajar, tampilanJamBerikutnya } from '../ringkasan-guru';
import { GridJadwal } from './GridJadwal';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-44 Jadwal Saya (GM, WLK). Server hanya mengembalikan jadwal milik user (guru.id_user); klien tidak mengirim id_guru.
 * Bagian "Hari ini" + grid seminggu (hanya baca). Pengawasan ujian menyusul modul ujian (Putaran 5).
 */
export function JadwalSayaGuruPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const [pilihSemester, setPilihSemester] = useState('');
  const kini = sekarangWib();
  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const semester = useMemo(() => semQ.data?.data ?? [], [semQ.data]);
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
      <h4 className="mb-3">Jadwal Saya</h4>
      {semester.length > 0 && (
        <label className="d-flex align-items-center gap-2 mb-3">
          Semester:
          <CFormSelect size="sm" value={pilihSemester || data?.id_semester || ''} onChange={(e) => setPilihSemester(e.target.value)} style={{ width: 'auto' }}>
            {semester.map((s) => <option key={s.id} value={s.id}>{labelSemester(s)}{s.is_active ? ' (aktif)' : ''}</option>)}
          </CFormSelect>
        </label>
      )}
      {sayaQ.isLoading ? <CSpinner size="sm" /> : sayaQ.isError ? <p className="text-danger">{pesanGalat(sayaQ.error)}</p> : data && data.jadwal.length === 0 ? (
        <PanelCard judul="Jadwal mengajar">
          <p className="mb-0">Belum ada kelas yang diampu pada semester ini. Hubungi Wakil Kepala Sekolah bidang kurikulum.</p>
        </PanelCard>
      ) : data ? (
        <>
          <CRow className="g-3 mb-3">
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
          <PanelCard
            judul={`Hari ini · ${namaHari(kini.hari)}`}
            aksi={data.rombel_wali.length > 0 ? (
              <CButton as={Link} to={`/admin/absensi?id_rombel=${data.rombel_wali[0]!.id}`} size="sm" color="primary" variant="outline">
                Absensi {data.rombel_wali[0]!.nama_rombel}
              </CButton>
            ) : undefined}
          >
            {hariIni.length === 0 ? <p className="mb-0 text-body-secondary">Tidak ada jadwal mengajar hari ini.</p> : (
              <CListGroup flush>
                {hariIni.map(({ slot, isi }) => slot.jenis === 'ISTIRAHAT' ? (
                  <CListGroupItem key={slot.id} className="small text-body-secondary py-1">Istirahat {rentangJam(slot)}</CListGroupItem>
                ) : (
                  <CListGroupItem key={slot.id} className="d-flex justify-content-between align-items-center">
                    <span>
                      <strong>{rentangJam(slot)}</strong> · {isi ? `${isi.nama_mapel} · ${isi.nama_rombel} · ${isi.nama_ruangan ?? 'Ruang belum ditentukan'}` : <span className="text-body-secondary">kosong</span>}
                    </span>
                    {isi && sedangBerlangsung(isi, kini) && <CBadge color="success">Berlangsung</CBadge>}
                  </CListGroupItem>
                ))}
              </CListGroup>
            )}
          </PanelCard>
          <div className="mt-3">
            <PanelCard judul={`Seminggu · ${data.jadwal.length} jam pelajaran`}>
              <GridJadwal grid={grid} jadwal={data.jadwal} sudut="guru" sorot={(j) => sedangBerlangsung(j, kini)} />
            </PanelCard>
          </div>
        </>
      ) : null}
    </>
  );
}
