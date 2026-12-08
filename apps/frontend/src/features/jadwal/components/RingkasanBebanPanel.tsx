import { CBadge, CListGroup, CListGroupItem } from '@coreui/react';
import type { JadwalPelajaran } from '@siakad/shared-types';
import { useMemo } from 'react';
import { PanelCard } from '../../../components/ui/PanelCard';

export interface RingkasanBebanPanelProps {
  jadwal: JadwalPelajaran[];
  /** `siswa`: tampilkan mapel + nama guru; `guru`: tampilkan mapel + nama rombel. */
  mode: 'siswa' | 'guru';
  judul?: string;
}

interface ItemBeban {
  kunci: string;
  judul: string;
  subjudul: string;
  jp: number;
}

/**
 * Panel ringkasan beban jam per minggu di samping GridJadwal (UX-06),
 * menyamakan tata letak Jadwal Siswa & Jadwal Saya Guru dengan Jadwal Pelajaran Admin.
 */
export function RingkasanBebanPanel({ jadwal, mode, judul }: RingkasanBebanPanelProps) {
  const daftar = useMemo<ItemBeban[]>(() => {
    const peta = new Map<string, ItemBeban>();
    for (const j of jadwal) {
      const kunci = mode === 'siswa' ? `${j.kode_mapel}|${j.nama_guru}` : `${j.kode_mapel}|${j.nama_rombel}`;
      const ada = peta.get(kunci);
      if (ada) {
        ada.jp += 1;
      } else {
        peta.set(kunci, {
          kunci,
          judul: j.nama_mapel,
          subjudul: mode === 'siswa' ? j.nama_guru : j.nama_rombel,
          jp: 1,
        });
      }
    }
    return [...peta.values()].sort((a, b) => a.judul.localeCompare(b.judul, 'id') || a.subjudul.localeCompare(b.subjudul, 'id'));
  }, [jadwal, mode]);

  const totalJp = jadwal.length;

  return (
    <PanelCard
      judul={judul ?? (mode === 'siswa' ? 'Daftar Mata Pelajaran' : 'Beban Mengajar')}
      aksi={<CBadge color="primary">{totalJp} JP/mgg</CBadge>}
    >
      {daftar.length === 0 ? (
        <p className="small text-body-secondary mb-0">Belum ada jadwal tercatat.</p>
      ) : (
        <CListGroup flush className="small">
          {daftar.map((item) => (
            <CListGroupItem key={item.kunci} className="px-0 py-2 d-flex justify-content-between align-items-start gap-2">
              <div className="min-w-0">
                <div className="fw-semibold text-truncate" title={item.judul}>{item.judul}</div>
                <div className="text-body-secondary text-truncate" title={item.subjudul}>{item.subjudul}</div>
              </div>
              <CBadge color="secondary" className="flex-shrink-0">{item.jp} JP</CBadge>
            </CListGroupItem>
          ))}
        </CListGroup>
      )}
    </PanelCard>
  );
}
