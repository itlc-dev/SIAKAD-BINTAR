import {
  CAlert, CCol, CFormSelect, CRow, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { cilCalendarCheck, cilCheckCircle, cilNotes, cilXCircle } from '@coreui/icons';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { PanelCard } from '../../../components/ui/PanelCard';
import { StatCard } from '../../../components/ui/StatCard';
import { ApiError } from '../../../lib/api-client';
import { sekarangWib } from '../../jadwal/grid';
import { AMBANG_KEHADIRAN, ringkasRekapSiswa } from '../absensi';
import { rekapAbsensi } from '../api';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/**
 * SO-05 Presensi Saya (portal siswa; BUG-092). Menampilkan rekap bulanan siswa yang sedang login memakai `GET /absensi/rekap`.
 * Server selalu menyaring ke akun siswa di token.
 */
export function PresensiSayaPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const kini = sekarangWib().tanggal;
  const tahunKini = Number(kini.slice(0, 4));
  const [params, setParams] = useSearchParams();
  const bulan = Number(params.get('bulan')) || Number(kini.slice(5, 7));
  const tahun = Number(params.get('tahun')) || tahunKini;

  const q = useQuery({
    queryKey: [jenjang, 'absensi', 'rekap-saya', bulan, tahun],
    queryFn: () => rekapAbsensi({ bulan, tahun }),
    retry: false,
  });

  const atur = (kunci: 'bulan' | 'tahun', nilai: string) => {
    const p = new URLSearchParams(params);
    p.set(kunci, nilai);
    setParams(p, { replace: true });
  };

  const data = q.data?.data ?? [];
  const ringkas = ringkasRekapSiswa(data);
  const tahunPilihan = [...new Set([tahunKini - 1, tahunKini, tahunKini + 1, tahun])].sort((a, b) => a - b);

  return (
    <>
      <h4 className="mb-3">Presensi Saya</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center d-print-none">
        <label className="d-flex align-items-center gap-2">
          Bulan:
          <CFormSelect size="sm" value={bulan} onChange={(e) => atur('bulan', e.target.value)} style={{ width: 'auto' }} aria-label="Bulan">
            {BULAN.map((b, i) => <option key={b} value={i + 1}>{b}</option>)}
          </CFormSelect>
        </label>
        <label className="d-flex align-items-center gap-2">
          Tahun:
          <CFormSelect size="sm" value={tahun} onChange={(e) => atur('tahun', e.target.value)} style={{ width: 'auto' }} aria-label="Tahun">
            {tahunPilihan.map((t) => <option key={t} value={t}>{t}</option>)}
          </CFormSelect>
        </label>
      </div>

      {q.isLoading ? (
        <CSpinner size="sm" />
      ) : q.isError ? (
        <CAlert color="danger">{pesanGalat(q.error)}</CAlert>
      ) : !ringkas ? (
        <PanelCard judul={`Rekap ${BULAN[bulan - 1]} ${tahun}`}>
          <p className="text-body-secondary mb-0">Belum ada rekap presensi untuk {BULAN[bulan - 1]} {tahun}.</p>
        </PanelCard>
      ) : (
        <>
          <CRow className="g-3 mb-3">
            <CCol sm={6} lg={3}><StatCard label="Hadir" nilai={ringkas.hadir} satuan="hari" warna="success" ikon={cilCheckCircle} /></CCol>
            <CCol sm={6} lg={3}><StatCard label="Sakit" nilai={ringkas.sakit} satuan="hari" warna="warning" ikon={cilNotes} /></CCol>
            <CCol sm={6} lg={3}><StatCard label="Izin" nilai={ringkas.izin} satuan="hari" warna="info" ikon={cilCalendarCheck} /></CCol>
            <CCol sm={6} lg={3}><StatCard label="Alpha" nilai={ringkas.alpha} satuan="hari" warna="danger" ikon={cilXCircle} /></CCol>
          </CRow>

          {ringkas.hariEfektif > 0 && ringkas.persentase < AMBANG_KEHADIRAN && (
            <CAlert color="warning">
              Kehadiran Anda pada {BULAN[bulan - 1]} {tahun} ({ringkas.persentase.toFixed(1)}%) berada di bawah {AMBANG_KEHADIRAN}%.
            </CAlert>
          )}

          <PanelCard judul={`Rekap ${BULAN[bulan - 1]} ${tahun}`}>
            <CTable hover responsive small className="align-middle mb-2">
              <CTableHead>
                <CTableRow>
                  <CTableHeaderCell>Rombel</CTableHeaderCell>
                  <CTableHeaderCell className="text-end">Hadir</CTableHeaderCell>
                  <CTableHeaderCell className="text-end">Sakit</CTableHeaderCell>
                  <CTableHeaderCell className="text-end">Izin</CTableHeaderCell>
                  <CTableHeaderCell className="text-end">Alpha</CTableHeaderCell>
                  <CTableHeaderCell className="text-end">Hari Tercatat</CTableHeaderCell>
                  <CTableHeaderCell className="text-end">Kehadiran</CTableHeaderCell>
                </CTableRow>
              </CTableHead>
              <CTableBody>
                {data.map((r) => (
                  <CTableRow key={`${r.id_rombel}-${r.bulan}-${r.tahun}`}>
                    <CTableDataCell>{r.nama_rombel}</CTableDataCell>
                    <CTableDataCell className="text-end">{r.total_hadir}</CTableDataCell>
                    <CTableDataCell className="text-end">{r.total_sakit}</CTableDataCell>
                    <CTableDataCell className="text-end">{r.total_izin}</CTableDataCell>
                    <CTableDataCell className="text-end">{r.total_alpha}</CTableDataCell>
                    <CTableDataCell className="text-end">{r.total_hari_efektif}</CTableDataCell>
                    <CTableDataCell className="text-end">{r.persentase_kehadiran.toFixed(1)}%</CTableDataCell>
                  </CTableRow>
                ))}
              </CTableBody>
            </CTable>
            <p className="small text-body-secondary mb-0">
              Rekap bulanan diperbarui setiap kali wali kelas menyimpan absensi harian.
            </p>
          </PanelCard>
        </>
      )}
    </>
  );
}
