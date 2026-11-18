import { describe, expect, it } from 'vitest';
import { saringDigit } from './FormBuilder';

describe('saringDigit (BUG-039)', () => {
  it('membuang semua karakter selain digit, termasuk dari teks yang ditempel', () => {
    expect(saringDigit('Rp 3.500.000,50')).toBe('350000050');
    expect(saringDigit('abc')).toBe('');
    expect(saringDigit('-12 3e4')).toBe('1234');
    expect(saringDigit('3500000')).toBe('3500000');
  });
});
