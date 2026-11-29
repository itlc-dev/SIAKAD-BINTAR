import {
  CAlert, CBadge, CButton, CFormSelect, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { JENIS_RAPOR_LIST, type JenisRapor } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { host } from '../../app/host';
import { PanelCard } from '../../components/ui/PanelCard';
import { ApiError } from '../../lib/api-client';
import { legerRapor } from './api';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * Tab Leger Nilai Rombel pada ADM-20 Rapor Kelas (`GET /rapor/leger`).
 * Menampilkan matriks nilai seluruh siswa × mapel beserta jumlah, rata-rata, dan peringkat.
 * Untuk Kurikulum 2013 menyediakan tombol beralih antara ringkasan Nilai Akhir dan rincian P/K serta menandai nilai di bawah KKM.
 */
export function TabLegerRapor(p: { idRombel: string; idSemester: string }) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const [jenisRapor, setJenisRapor] = useState<JenisRapor>('SAS');
  const [rinciPk, setRinciPk] = useState(false);

  const q = useQuery({
    queryKey: [jenjang, 'rapor', 'leger', p.idRombel, p.idSemester, jenisRapor],
    queryFn: () => legerRapor(p.idRombel, p.idSemester, jenisRapor),
    enabled: p.idRombel !== '' && p.idSemester !== '',
    retry: false,
  });
  const data = q.data?.data;
  const adalahK13 = data?.jenis_kurikulum === 'K13';

  return (
    <PanelCard
      judul="Leger Nilai Rombel"
      aksi={(
        <div className="d-flex flex-wrap align-items-center gap-2">
          {adalahK13 && (
            <CButton size="sm" color={rinciPk ? 'primary' : 'secondary'} variant="outline" onClick={() => setRinciPk((v) => !v)}>
              {rinciPk ? 'Tampilkan Nilai Akhir' : 'Tampilkan Rinci P & K'}
            </CButton>
          )}
          <CFormSelect size="sm" value={jenisRapor} onChange={(e) => setJenisRapor(e.target.value as JenisRapor)} style={{ width: 'auto' }} aria-label="Jenis leger">
            {JENIS_RAPOR_LIST.map((j) => <option key={j} value={j}>{j === 'SAS' ? 'Leger Akhir (SAS/PAS)' : 'Leger Tengah Semester (STS/PTS)'}</option>)}
          </CFormSelect>
        </div>
      )}
    >
      {q.isLoading ? <CSpinner size="sm" /> : q.isError ? <CAlert color="danger">{pesanGalat(q.error)}</CAlert> : !data ? null : (
        <>
          <div className="table-responsive">
            <CTable small bordered hover className="align-middle mb-2">
              <CTableHead>
                <CTableRow>
                  <CTableHeaderCell rowSpan={adalahK13 && rinciPk ? 2 : 1} className="text-center" style={{ width: 42 }}>No</CTableHeaderCell>
                  <CTableHeaderCell rowSpan={adalahK13 && rinciPk ? 2 : 1} style={{ minWidth: 180 }}>Nama Siswa</CTableHeaderCell>
                  {data.mapel.map((m) => (
                    <CTableHeaderCell key={m.id_mata_pelajaran} colSpan={adalahK13 && rinciPk ? 2 : 1} className="text-center" title={m.nama_mapel}>
                      <div>{m.kode_mapel}</div>
                      {adalahK13 && m.kkm !== null && <div className="small fw-normal text-body-secondary">KKM {m.kkm}</div>}
                    </CTableHeaderCell>
                  ))}
                  <CTableHeaderCell rowSpan={adalahK13 && rinciPk ? 2 : 1} className="text-center">Jumlah</CTableHeaderCell>
                  <CTableHeaderCell rowSpan={adalahK13 && rinciPk ? 2 : 1} className="text-center">Rata-rata</CTableHeaderCell>
                  <CTableHeaderCell rowSpan={adalahK13 && rinciPk ? 2 : 1} className="text-center">Rank</CTableHeaderCell>
                </CTableRow>
                {adalahK13 && rinciPk && (
                  <CTableRow>
                    {data.mapel.map((m) => (
                      <Fragment key={m.id_mata_pelajaran}>
                        <CTableHeaderCell className="text-center small text-body-secondary">P</CTableHeaderCell>
                        <CTableHeaderCell className="text-center small text-body-secondary">K</CTableHeaderCell>
                      </Fragment>
                    ))}
                  </CTableRow>
                )}
              </CTableHead>
              <CTableBody>
                {data.baris.map((b, i) => (
                  <CTableRow key={b.id_siswa}>
                    <CTableDataCell className="text-center">{b.nomor_urut ?? i + 1}</CTableDataCell>
                    <CTableDataCell>
                      <div className="fw-semibold">{b.nama_lengkap}</div>
                      {b.nisn && <div className="small text-body-secondary">{b.nisn}</div>}
                    </CTableDataCell>
                    {data.mapel.map((m) => {
                      const n = b.nilai[m.kode_mapel];
                      const kkm = n?.kkm ?? m.kkm;
                      if (adalahK13 && rinciPk) {
                        const kurangP = kkm !== null && n?.pengetahuan !== null && n?.pengetahuan !== undefined && n.pengetahuan < kkm;
                        const kurangK = kkm !== null && n?.keterampilan !== null && n?.keterampilan !== undefined && n.keterampilan < kkm;
                        return (
                          <Fragment key={`${b.id_siswa}-${m.kode_mapel}`}>
                            <CTableDataCell className={`text-center ${kurangP ? 'text-danger fw-semibold' : ''}`}>
                              {n?.pengetahuan !== null && n?.pengetahuan !== undefined ? Math.round(n.pengetahuan) : '-'}
                            </CTableDataCell>
                            <CTableDataCell className={`text-center ${kurangK ? 'text-danger fw-semibold' : ''}`}>
                              {n?.keterampilan !== null && n?.keterampilan !== undefined ? Math.round(n.keterampilan) : '-'}
                            </CTableDataCell>
                          </Fragment>
                        );
                      }
                      const kurang = kkm !== null && n?.akhir !== null && n?.akhir !== undefined && n.akhir < kkm;
                      return (
                        <CTableDataCell key={`${b.id_siswa}-${m.kode_mapel}`} className={`text-center ${kurang ? 'text-danger fw-semibold' : ''}`}>
                          {n?.akhir !== null && n?.akhir !== undefined ? Math.round(n.akhir) : '-'}
                        </CTableDataCell>
                      );
                    })}
                    <CTableDataCell className="text-center fw-semibold">{b.jumlah !== null ? b.jumlah.toFixed(1) : '-'}</CTableDataCell>
                    <CTableDataCell className="text-center fw-bold text-primary">{b.rata_rata !== null ? b.rata_rata.toFixed(2) : '-'}</CTableDataCell>
                    <CTableDataCell className="text-center">
                      {b.jumlah !== null ? <CBadge color={b.peringkat_unik <= 3 ? 'success' : 'secondary'}>{b.peringkat_unik}</CBadge> : '-'}
                    </CTableDataCell>
                  </CTableRow>
                ))}
                {data.baris.length === 0 && (
                  <CTableRow>
                    <CTableDataCell colSpan={data.mapel.length * (adalahK13 && rinciPk ? 2 : 1) + 5} className="text-center text-body-secondary py-3">
                      Belum ada data leger untuk rombel ini.
                    </CTableDataCell>
                  </CTableRow>
                )}
              </CTableBody>
            </CTable>
          </div>
          {adalahK13 && (
            <p className="small text-body-secondary mb-0">
              Nilai berwarna merah menandakan capaian di bawah KKM. Peringkat unik membedakan jumlah nilai yang sama berdasarkan nomor urut siswa.
            </p>
          )}
        </>
      )}
    </PanelCard>
  );
}
