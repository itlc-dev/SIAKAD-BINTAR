import { describe, expect, it } from 'vitest';
import { periksaFormSandi } from './sandi';

describe('periksaFormSandi (T2-08)', () => {
  it('lolos untuk sandi baru yang sah', () => {
    expect(periksaFormSandi('Siakad#Dev2026', 'SandiBaru#26', 'SandiBaru#26')).toEqual({});
  });
  it('menolak kosong, pendek, sama dengan lama, dan ulangan tidak cocok', () => {
    expect(periksaFormSandi('', 'pendek', 'beda')).toEqual({
      sandi_lama: 'Kata sandi saat ini wajib diisi', sandi_baru: 'Minimal 8 karakter', ulang: 'Ulangi kata sandi baru dengan tepat',
    });
    expect(periksaFormSandi('SamaSaja1', 'SamaSaja1', 'SamaSaja1').sandi_baru).toBe('Tidak boleh sama dengan kata sandi saat ini');
  });
});
