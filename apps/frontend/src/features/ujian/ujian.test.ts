import { describe, expect, it } from 'vitest';
import { CSS_KARTU_UJIAN, labelStatusKartu, namaJenisUjian } from './ujian';

describe('ujian', () => {
  it('hanya kartu reguler dan sementara yang bisa dicetak', () => {
    expect(labelStatusKartu('REGULAR_UNLOCKED').bisaCetak).toBe(true);
    expect(labelStatusKartu('TEMPORARY_OVERRIDE')).toMatchObject({ bisaCetak: true, warna: 'warning' });
    expect(labelStatusKartu('EXPIRED_OVERRIDE').bisaCetak).toBe(false);
    expect(labelStatusKartu('BLOCKED')).toMatchObject({ bisaCetak: false, warna: 'danger' });
  });

  it('nama jenis ujian', () => {
    expect(namaJenisUjian('PTS')).toBe('Penilaian Tengah Semester');
    expect(namaJenisUjian('LAIN')).toBe('LAIN');
  });

  it('BUG-071: CSS cetak kartu memakai A4 margin aman, mempertahankan border luar, break-inside avoid, tanpa position fixed', () => {
    expect(CSS_KARTU_UJIAN).toContain('@page { size: A4; margin: 10mm; }');
    expect(CSS_KARTU_UJIAN).toContain('border: 1px solid #000 !important');
    expect(CSS_KARTU_UJIAN).toContain('break-inside: avoid');
    expect(CSS_KARTU_UJIAN).not.toContain('border: 0');
    expect(CSS_KARTU_UJIAN).not.toContain('position: fixed');
  });
});
