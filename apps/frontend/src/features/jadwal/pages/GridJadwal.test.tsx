import type { JadwalPelajaran } from '@siakad/shared-types';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { susunGrid } from '../grid';
import { GridJadwal } from './GridJadwal';

const slotEnamHari = ([1, 2, 3, 4, 5, 6] as const).map((hari) => ({
  id: `s-${hari}`,
  hari,
  jam_ke: 1,
  jam_mulai: '07:00',
  jam_selesai: '07:40',
  jenis: 'PELAJARAN' as const,
  id_semester: 'sem',
  dipakai: 0,
}));

const contohJadwal: JadwalPelajaran = {
  id: 'j-1',
  id_semester: 'sem',
  id_pengampu: 'p-1',
  id_guru: 'g-1',
  id_rombel: 'r-1',
  id_slot_jam: 's-1',
  id_ruangan: 'ruang-1',
  hari: 1,
  jam_ke: 1,
  jam_mulai: '07:00',
  jam_selesai: '07:40',
  kode_mapel: 'MTK',
  nama_mapel: 'Matematika',
  nama_guru: 'Bu Ani',
  nama_rombel: '7A',
  nama_ruangan: 'Ruang 7A',
};

describe('GridJadwal (BUG-072 & PRM-12)', () => {
  it('membungkus tabel dengan kelas cetak lanskap dan kelas grid-jadwal agar 6 hari tidak terpotong saat dicetak', () => {
    const html = renderToStaticMarkup(<GridJadwal grid={susunGrid(slotEnamHari)} jadwal={[]} sudut="rombel" />);
    expect(html).toContain('class="cetak-lanskap"');
    expect(html).toContain('grid-jadwal');
    expect(html).toContain('grid-jadwal-jam');
    expect(html).toContain('Jumat');
    expect(html).toContain('Sabtu');
    expect(html).not.toContain('grid-jadwal-pegangan');
    expect(html).not.toContain('+ isi');
  });

  it('menampilkan atribut seret, pegangan non-cetak, dan akses papan ketik saat mode edit aktif (PRM-12)', () => {
    const html = renderToStaticMarkup(
      <GridJadwal
        grid={susunGrid(slotEnamHari)}
        jadwal={[contohJadwal]}
        sudut="rombel"
        bisaKlik
        onKlik={() => undefined}
        bisaSeret
      />,
    );
    expect(html).toContain('data-slot-id="s-1"');
    expect(html).toContain('sel-jadwal-bisa-seret');
    expect(html).toContain('grid-jadwal-pegangan d-print-none');
    expect(html).toContain('role="button"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('+ isi');
  });
});
