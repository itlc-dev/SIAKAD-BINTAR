import { describe, expect, it } from 'vitest';
import { labelStatusKartu, namaJenisUjian } from './ujian';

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
});
