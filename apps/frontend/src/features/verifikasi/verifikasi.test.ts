import { describe, expect, it } from 'vitest';
import { hashSama, potongHash, sha256Hex, tanggalWib } from './verifikasi';

describe('PUB-05 verifikasi (BUG-041)', () => {
  it('tanggal tanda tangan ditampilkan dalam WIB, bukan UTC', () => {
    expect(tanggalWib('2026-11-17T20:00:00.000Z')).toBe('18 November 2026');
    expect(tanggalWib('2026-11-17T10:00:00.000Z')).toBe('17 November 2026');
    expect(tanggalWib(null)).toBe('-');
  });

  it('sidik jari dipotong untuk tampilan ponsel', () => {
    expect(potongHash('a'.repeat(64))).toBe(`${'a'.repeat(12)}…${'a'.repeat(8)}`);
    expect(potongHash('abc')).toBe('abc');
  });

  it('SHA-256 dihitung di browser dan dibandingkan tanpa peduli huruf besar-kecil', async () => {
    const h = await sha256Hex(new TextEncoder().encode('abc').buffer as ArrayBuffer);
    expect(h).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(hashSama(h.toUpperCase(), h)).toBe(true);
    expect(hashSama(h, '0'.repeat(64))).toBe(false);
  });
});
