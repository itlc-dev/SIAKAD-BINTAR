import { CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react';
import type { JadwalPelajaran, SlotJam } from '@siakad/shared-types';
import { namaHari, petaSel, rentangJam, type Grid } from '../grid';

/**
 * Grid hari (kolom) × jam ke (baris) untuk ADM-41 dan ADM-44. Isi sel menurut sudut pandang: per rombel menampilkan guru,
 * per guru menampilkan rombel, per ruang menampilkan rombel + guru. Baris istirahat abu-abu dan tidak bisa diklik.
 */
export function GridJadwal(p: {
  grid: Grid;
  jadwal: JadwalPelajaran[];
  sudut: 'rombel' | 'guru' | 'ruang';
  bisaKlik?: boolean;
  onKlik?: (slot: SlotJam, isi: JadwalPelajaran | undefined) => void;
  /** Sel yang ditandai "sedang berlangsung". */
  sorot?: (isi: JadwalPelajaran) => boolean;
}) {
  const sel = petaSel(p.jadwal);
  return (
    <div className="cetak-lanskap">
      <CTable bordered small responsive className="grid-jadwal mb-0 align-middle" style={{ tableLayout: 'fixed', minWidth: 120 + p.grid.hari.length * 140 }}>
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell className="grid-jadwal-jam" style={{ width: 90 }}>Jam ke</CTableHeaderCell>
            {p.grid.hari.map((h) => <CTableHeaderCell key={h} className="text-center">{namaHari(h)}</CTableHeaderCell>)}
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {p.grid.baris.map((b) => (
            <CTableRow key={b.jam_ke}>
              <CTableHeaderCell className="small">{b.istirahat ? 'Istirahat' : b.jam_ke}</CTableHeaderCell>
              {p.grid.hari.map((h) => {
                const s = b.slot[h];
                if (!s) return <CTableDataCell key={h} className="bg-body-secondary" />;
                if (s.jenis === 'ISTIRAHAT') {
                  return <CTableDataCell key={h} className="bg-body-tertiary text-body-secondary small text-center">{rentangJam(s)}</CTableDataCell>;
                }
                const isi = sel.get(s.id);
                const klik = p.bisaKlik && p.onKlik ? () => p.onKlik?.(s, isi) : undefined;
                return (
                  <CTableDataCell
                    key={h}
                    className={`small ${isi && p.sorot?.(isi) ? 'table-success' : ''}`}
                    onClick={klik}
                    style={{ cursor: klik ? 'pointer' : undefined, height: 64 }}
                    title={rentangJam(s)}
                  >
                    {isi ? (
                      <>
                        <div className="fw-semibold text-truncate">{isi.nama_mapel}</div>
                        <div className="text-truncate">{p.sudut === 'rombel' ? isi.nama_guru : p.sudut === 'guru' ? isi.nama_rombel : `${isi.nama_rombel} · ${isi.nama_guru}`}</div>
                        <div className="text-body-secondary text-truncate">{isi.nama_ruangan ?? 'Ruang belum ditentukan'}</div>
                      </>
                    ) : (
                      <span className="text-body-secondary">{klik ? '+ isi' : ''}</span>
                    )}
                  </CTableDataCell>
                );
              })}
            </CTableRow>
          ))}
        </CTableBody>
      </CTable>
    </div>
  );
}
