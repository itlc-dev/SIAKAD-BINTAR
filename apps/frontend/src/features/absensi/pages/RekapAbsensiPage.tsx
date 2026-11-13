import { CAlert, CFormSelect, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { sekarangWib } from '../../jadwal/grid';
import { AMBANG_KEHADIRAN, perluPerhatian, urutRekap } from '../absensi';
import { rekapAbsensi } from '../api';
import { usePilihanRombel } from '../pilihan-rombel';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/**
 * ADM-26 Rekap Absensi (AJ, KS, WLK, BK). WLK hanya rombel perwaliannya (disaring server juga).
 * `total_hari_efektif` dan `persentase_kehadiran` belum punya sumber yang benar (GAP-13): kolomnya disembunyikan, urut alpha
 * terbanyak; baris dengan kehadiran < 80% tetap disorot. SEMENTARA: rekap dihitung ulang saat absensi disimpan (job malam belum ada).
 */
export function RekapAbsensiPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const kini = sekarangWib().tanggal;
  const [params, setParams] = useSearchParams();
  const pilihan = usePilihanRombel(['ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'GURU_BK']);
  const idRombel = params.get('id_rombel') || pilihan.daftar[0]?.id || '';
  const bulan = Number(params.get('bulan')) || Number(kini.slice(5, 7));
  const tahun = Number(params.get('tahun')) || Number(kini.slice(0, 4));
  const q = useQuery({
    queryKey: [jenjang, 'absensi', 'rekap', idRombel, bulan, tahun],
    queryFn: () => rekapAbsensi({ id_rombel: idRombel, bulan, tahun }),
    enabled: idRombel !== '',
    retry: false,
  });
  const atur = (kunci: string, nilai: string) => {
    const p = new URLSearchParams(params);
    p.set(kunci, nilai);
    setParams(p, { replace: true });
  };
  const data = urutRekap(q.data?.data ?? []);
  const tahunPilihan = [tahun - 1, tahun, tahun + 1];

  return (
    <>
      <h4 className="mb-3">Rekap Absensi</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center d-print-none">
        <label className="d-flex align-items-center gap-2">
          Rombel:
          <CFormSelect size="sm" value={idRombel} onChange={(e) => atur('id_rombel', e.target.value)} style={{ width: 'auto' }}>
            {pilihan.daftar.length === 0 && <option value="">Tidak ada rombel</option>}
            {pilihan.daftar.map((x) => <option key={x.id} value={x.id}>{x.nama_rombel}</option>)}
          </CFormSelect>
        </label>
        <CFormSelect size="sm" value={bulan} onChange={(e) => atur('bulan', e.target.value)} style={{ width: 'auto' }} aria-label="Bulan">
          {BULAN.map((b, i) => <option key={b} value={i + 1}>{b}</option>)}
        </CFormSelect>
        <CFormSelect size="sm" value={tahun} onChange={(e) => atur('tahun', e.target.value)} style={{ width: 'auto' }} aria-label="Tahun">
          {tahunPilihan.map((t) => <option key={t} value={t}>{t}</option>)}
        </CFormSelect>
      </div>
      {pilihan.galat && <CAlert color="danger">{pesanGalat(pilihan.galat)}</CAlert>}
      <PanelCard judul={`Rekap ${BULAN[bulan - 1]} ${tahun}`}>
        <p className="small text-body-secondary">
          Rekap diperbarui setiap kali wali kelas menyimpan absensi. Baris dengan kehadiran di bawah {AMBANG_KEHADIRAN}% disorot.
        </p>
        {q.isLoading ? <CSpinner size="sm" /> : q.isError ? <p className="text-danger mb-0">{pesanGalat(q.error)}</p> : data.length === 0 ? (
          <p className="text-body-secondary mb-0">Belum ada rekap untuk bulan ini.</p>
        ) : (
          <CTable hover responsive small>
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell>Nama</CTableHeaderCell>
                <CTableHeaderCell className="text-end">Hadir</CTableHeaderCell>
                <CTableHeaderCell className="text-end">Sakit</CTableHeaderCell>
                <CTableHeaderCell className="text-end">Izin</CTableHeaderCell>
                <CTableHeaderCell className="text-end">Alpha</CTableHeaderCell>
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {data.map((r) => (
                <CTableRow key={r.id_siswa} color={perluPerhatian(r) ? 'warning' : undefined}>
                  <CTableDataCell>{r.nama_lengkap}</CTableDataCell>
                  <CTableDataCell className="text-end">{r.total_hadir}</CTableDataCell>
                  <CTableDataCell className="text-end">{r.total_sakit}</CTableDataCell>
                  <CTableDataCell className="text-end">{r.total_izin}</CTableDataCell>
                  <CTableDataCell className="text-end">{r.total_alpha}</CTableDataCell>
                </CTableRow>
              ))}
            </CTableBody>
          </CTable>
        )}
      </PanelCard>
    </>
  );
}
