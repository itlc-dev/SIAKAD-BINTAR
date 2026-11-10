import { describe, expect, it } from 'vitest';
import { paramAsing } from './param';

describe('paramAsing', () => {
  it('mengembalikan nama parameter yang tidak ada di daftar dikenal', () => {
    const q = new URLSearchParams('page=1&limit=20&search=budi');
    expect(paramAsing(q, ['page', 'limit', 'q'])).toEqual(['search']);
  });

  it('kosong bila semua parameter dikenal', () => {
    const q = new URLSearchParams('page=1&limit=20&q=budi');
    expect(paramAsing(q, ['page', 'limit', 'q'])).toEqual([]);
  });

  it('tidak menggandakan parameter yang muncul berulang', () => {
    const q = new URLSearchParams('x=1&x=2');
    expect(paramAsing(q, [])).toEqual(['x']);
  });
});
