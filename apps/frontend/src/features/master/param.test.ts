import { describe, expect, it } from 'vitest';
import { namaParamCari } from './param';

describe('namaParamCari', () => {
  it('memakai `q` bila konfigurasi tidak menyebut nama parameter (sesuai DTO backend)', () => {
    expect(namaParamCari({})).toBe('q');
  });

  it('tidak pernah menghasilkan `search` secara bawaan', () => {
    expect(namaParamCari({})).not.toBe('search');
  });

  it('menghormati nama parameter yang disebut eksplisit', () => {
    expect(namaParamCari({ paramCari: 'cari' })).toBe('cari');
  });
});
