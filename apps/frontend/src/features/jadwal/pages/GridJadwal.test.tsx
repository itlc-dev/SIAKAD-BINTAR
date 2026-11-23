import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { susunGrid } from '../grid';
import { GridJadwal } from './GridJadwal';

describe('GridJadwal (BUG-072)', () => {
  it('membungkus tabel dengan kelas cetak lanskap dan kelas grid-jadwal agar 6 hari tidak terpotong saat dicetak', () => {
    const slot = ([1, 2, 3, 4, 5, 6] as const).map((hari) => ({
      id: `s-${hari}`,
      hari,
      jam_ke: 1,
      jam_mulai: '07:00',
      jam_selesai: '07:40',
      jenis: 'PELAJARAN' as const,
      id_semester: 'sem', dipakai: 0,
    }));
    const html = renderToStaticMarkup(<GridJadwal grid={susunGrid(slot)} jadwal={[]} sudut="rombel" />);
    expect(html).toContain('class="cetak-lanskap"');
    expect(html).toContain('grid-jadwal');
    expect(html).toContain('grid-jadwal-jam');
    expect(html).toContain('Jumat');
    expect(html).toContain('Sabtu');
  });
});
