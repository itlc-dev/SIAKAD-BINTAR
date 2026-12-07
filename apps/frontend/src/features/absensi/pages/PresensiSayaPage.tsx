import {
  CBadge, CButton, CCard, CCardBody, CCol, CFormSelect, CRow, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead,
  CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { cilCalendarCheck, cilCheckCircle, cilNotes, cilXCircle } from '@coreui/icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { StatCard } from '../../../components/ui/StatCard';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { sekarangWib } from '../../jadwal/grid';
import { useAnakOrtu } from '../../orang-tua/AnakOrtuContext';
import { AMBANG_KEHADIRAN, LABEL_STATUS, ringkasRekapSiswa } from '../absensi';
import { lihatBukti, rekapAbsensi, riwayatAbsensi } from '../api';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const NAMA_STATUS_ABSENSI = { HADIR: 'Hadir', SAKIT: 'Sakit', IZIN: 'Izin', ALPHA: 'Alpha' } as const;

/**
 * SO-05 Presensi Saya (portal siswa & orang tua; BUG-092, ROLE-02).
 * Menampilkan rekap bulanan dan riwayat presensi harian siswa atau anak yang sedang dipilih.
 */
export function PresensiSayaPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const { idSiswaAktif, siap } = useAnakOrtu();
  const [bukaId, setBukaId] = useState<string | null>(null);
  const kini = sekarangWib().tanggal;
  const tahunKini = Number(kini.slice(0, 4));
  const [params, setParams] = useSearchParams();
  const bulan = Number(params.get('bulan')) || Number(kini.slice(5, 7));
  const tahun = Number(params.get('tahun')) || tahunKini;

  const qRekap = useQuery({
    queryKey: [jenjang, 'absensi', 'rekap-saya', bulan, tahun, idSiswaAktif ?? 'saya'],
    queryFn: () => rekapAbsensi({ bulan, tahun, ...(idSiswaAktif ? { id_siswa: idSiswaAktif } : {}) }),
    enabled: siap,
    retry: false,
  });

  const qRiwayat = useQuery({
    queryKey: [jenjang, 'absensi', 'riwayat-saya', bulan, tahun, idSiswaAktif ?? 'saya'],
    queryFn: () => riwayatAbsensi({ bulan, tahun, ...(idSiswaAktif ? { id_siswa: idSiswaAktif } : {}) }),
    enabled: siap,
    retry: false,
  });

  const atur = (kunci: 'bulan' | 'tahun', nilai: string) => {
    const p = new URLSearchParams(params);
    p.set(kunci, nilai);
    setParams(p, { replace: true });
  };

  const geserBulan = (delta: -1 | 1) => {
    let b = bulan + delta;
    let t = tahun;
    if (b < 1) {
      b = 12;
      t -= 1;
    } else if (b > 12) {
      b = 1;
      t += 1;
    }
    const p = new URLSearchParams(params);
    p.set('bulan', String(b));
    p.set('tahun', String(t));
    setParams(p, { replace: true });
  };

  async function bukaBerkasBukti(id: string) {
    setBukaId(id);
    try {
      await lihatBukti(id);
    } catch (e) {
      dialog.gagal(pesanGalat(e));
    } finally {
      setBukaId(null);
    }
  }

  const data = qRekap.data?.data ?? [];
  const riwayat = qRiwayat.data?.data ?? [];
  const ringkas = ringkasRekapSiswa(data);
  const tahunPilihan = [...new Set([tahunKini - 1, tahunKini, tahunKini + 1, tahun])].sort((a, b) => a - b);
  const adaJam = riwayat.some((r) => Boolean(r.jam_masuk || r.jam_pulang));

  return (
    <>
      <h4 className="mb-3">Presensi</h4>
      <div className="d-flex flex-wrap gap-2 mb-3 align-items-center d-print-none">
        <CButton size="sm" color="secondary" variant="outline" aria-label="Bulan sebelumnya" onClick={() => geserBulan(-1)}>
          ◀
        </CButton>
        <CFormSelect size="sm" value={bulan} onChange={(e) => atur('bulan', e.target.value)} style={{ width: 'auto' }} aria-label="Bulan">
          {BULAN.map((b, i) => <option key={b} value={i + 1}>{b}</option>)}
        </CFormSelect>
        <CFormSelect size="sm" value={tahun} onChange={(e) => atur('tahun', e.target.value)} style={{ width: 'auto' }} aria-label="Tahun">
          {tahunPilihan.map((t) => <option key={t} value={t}>{t}</option>)}
        </CFormSelect>
        <CButton size="sm" color="secondary" variant="outline" aria-label="Bulan berikutnya" onClick={() => geserBulan(1)}>
          ▶
        </CButton>
      </div>

      {siap && qRekap.isLoading ? (
        <CSpinner size="sm" />
      ) : qRekap.isError ? (
        <div className="alert alert-danger">{pesanGalat(qRekap.error)}</div>
      ) : !ringkas ? (
        <PanelCard judul={`Rekap ${BULAN[bulan - 1]} ${tahun}`}>
          <p className="text-body-secondary mb-0">Belum ada rekap presensi untuk {BULAN[bulan - 1]} {tahun}.</p>
        </PanelCard>
      ) : (
        <>
          <CRow className="g-3 mb-3">
            <CCol xs={6} lg={3}><StatCard label="Hadir" nilai={ringkas.hadir} satuan="hari" warna="success" ikon={cilCheckCircle} /></CCol>
            <CCol xs={6} lg={3}><StatCard label="Sakit" nilai={ringkas.sakit} satuan="hari" warna="warning" ikon={cilNotes} /></CCol>
            <CCol xs={6} lg={3}><StatCard label="Izin" nilai={ringkas.izin} satuan="hari" warna="info" ikon={cilCalendarCheck} /></CCol>
            <CCol xs={6} lg={3}><StatCard label="Alpha" nilai={ringkas.alpha} satuan="hari" warna="danger" ikon={cilXCircle} /></CCol>
          </CRow>

          {ringkas.hariEfektif > 0 && ringkas.persentase < AMBANG_KEHADIRAN && (
            <div className="alert alert-warning">
              Kehadiran pada {BULAN[bulan - 1]} {tahun} ({ringkas.persentase.toFixed(1)}%) berada di bawah {AMBANG_KEHADIRAN}%.
            </div>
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

      <PanelCard judul={`Riwayat Harian · ${BULAN[bulan - 1]} ${tahun}`}>
        {siap && qRiwayat.isLoading ? (
          <CSpinner size="sm" />
        ) : qRiwayat.isError ? (
          <div className="alert alert-danger mb-0">{pesanGalat(qRiwayat.error)}</div>
        ) : riwayat.length === 0 ? (
          <p className="text-body-secondary mb-0">Belum ada catatan presensi harian pada bulan ini.</p>
        ) : (
          <>
            <div className="d-none d-md-block">
              <CTable hover responsive small className="align-middle mb-0">
                <CTableHead>
                  <CTableRow>
                    <CTableHeaderCell>Tanggal</CTableHeaderCell>
                    <CTableHeaderCell>Status</CTableHeaderCell>
                    {adaJam && <CTableHeaderCell>Jam Masuk</CTableHeaderCell>}
                    {adaJam && <CTableHeaderCell>Jam Pulang</CTableHeaderCell>}
                    <CTableHeaderCell>Keterangan</CTableHeaderCell>
                    <CTableHeaderCell className="text-end">Bukti</CTableHeaderCell>
                  </CTableRow>
                </CTableHead>
                <CTableBody>
                  {riwayat.map((r) => {
                    const meta = LABEL_STATUS[r.status_kehadiran];
                    return (
                      <CTableRow key={r.id}>
                        <CTableDataCell className="text-nowrap">{tanggalIndonesia(r.tanggal)}</CTableDataCell>
                        <CTableDataCell>
                          <CBadge color={meta.warna}>{NAMA_STATUS_ABSENSI[r.status_kehadiran]}</CBadge>
                        </CTableDataCell>
                        {adaJam && <CTableDataCell>{r.jam_masuk ?? '-'}</CTableDataCell>}
                        {adaJam && <CTableDataCell>{r.jam_pulang ?? '-'}</CTableDataCell>}
                        <CTableDataCell className="small">{r.keterangan ?? '-'}</CTableDataCell>
                        <CTableDataCell className="text-end">
                          {r.ada_bukti ? (
                            <CButton
                              size="sm"
                              color="primary"
                              variant="outline"
                              disabled={bukaId === r.id}
                              onClick={() => void bukaBerkasBukti(r.id)}
                            >
                              {bukaId === r.id ? 'Membuka…' : 'Lihat Bukti'}
                            </CButton>
                          ) : '-'}
                        </CTableDataCell>
                      </CTableRow>
                    );
                  })}
                </CTableBody>
              </CTable>
            </div>

            <div className="d-md-none d-flex flex-column gap-2">
              {riwayat.map((r) => {
                const meta = LABEL_STATUS[r.status_kehadiran];
                return (
                  <CCard key={r.id} className="border">
                    <CCardBody className="py-2 px-3 small">
                      <div className="d-flex justify-content-between align-items-center gap-2">
                        <span className="fw-semibold">{tanggalIndonesia(r.tanggal)}</span>
                        <CBadge color={meta.warna}>{NAMA_STATUS_ABSENSI[r.status_kehadiran]}</CBadge>
                      </div>
                      {(r.jam_masuk || r.jam_pulang) && (
                        <div className="text-body-secondary mt-1">
                          Masuk {r.jam_masuk ?? '-'} · Pulang {r.jam_pulang ?? '-'}
                        </div>
                      )}
                      {r.keterangan && <div className="mt-1">{r.keterangan}</div>}
                      {r.ada_bukti && (
                        <div className="mt-2">
                          <CButton
                            size="sm"
                            color="primary"
                            variant="outline"
                            disabled={bukaId === r.id}
                            onClick={() => void bukaBerkasBukti(r.id)}
                          >
                            {bukaId === r.id ? 'Membuka…' : 'Lihat Bukti'}
                          </CButton>
                        </div>
                      )}
                    </CCardBody>
                  </CCard>
                );
              })}
            </div>
          </>
        )}
      </PanelCard>
    </>
  );
}
