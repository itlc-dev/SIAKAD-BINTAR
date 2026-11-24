import { describe, expect, it } from 'vitest';
import { halamanTerkoreksi } from './DataTable';

describe('DataTable halamanTerkoreksi', () => {
  it('menurunkan halaman saat jumlah total berkurang', () => {
    expect(halamanTerkoreksi(3, 25, 20)).toBe(2);
    expect(halamanTerkoreksi(2, 0, 20)).toBe(2);
    expect(halamanTerkoreksi(1, 5, 20)).toBe(1);
  });
});
