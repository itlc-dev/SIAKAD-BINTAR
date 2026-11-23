import { describe, expect, it } from 'vitest';
import { judulPanelJadwal, sedangEditJadwal } from './mode-edit';

describe('mode edit jadwal (PRM-11)', () => {
  it('bawaan mode lihat: walau berhak ubah, sel belum bisa diklik sebelum mode edit aktif', () => {
    expect(sedangEditJadwal(true, 'rombel', false)).toBe(false);
    expect(sedangEditJadwal(true, 'rombel', true)).toBe(true);
  });

  it('peran baca-saja atau tampilan per guru/ruang tidak pernah masuk mode edit', () => {
    expect(sedangEditJadwal(false, 'rombel', true)).toBe(false);
    expect(sedangEditJadwal(true, 'guru', true)).toBe(false);
    expect(sedangEditJadwal(true, 'ruang', true)).toBe(false);
  });

  it('judul panel mencerminkan mode lihat dan mode edit', () => {
    expect(judulPanelJadwal('rombel', false)).toBe('Grid per rombel (mode lihat)');
    expect(judulPanelJadwal('rombel', true)).toBe('Grid per rombel (mode edit)');
    expect(judulPanelJadwal('guru', false)).toBe('Grid per guru (hanya lihat)');
    expect(judulPanelJadwal('ruang', false)).toBe('Grid per ruang (hanya lihat)');
  });
});
