import { describe, expect, it } from 'vitest';
import { faseDariTingkat } from './mapel-fase';

describe('faseDariTingkat (BUG-108)', () => {
  it('mengikuti tingkat, sama dengan aturan kelas (A: 1-2, B: 3-4, C: 5-6, D: 7-9, E: 10, F: 11-12)', () => {
    const harapan: Record<string, string> = { '1': 'A', '2': 'A', '3': 'B', '4': 'B', '5': 'C', '6': 'C', '7': 'D', '9': 'D', '10': 'E', '11': 'F', '12': 'F' };
    for (const [tingkat, fase] of Object.entries(harapan)) expect(faseDariTingkat(tingkat)).toBe(fase);
  });

  it('tingkat kosong (semua tingkat) atau tidak dikenal = fase kosong', () => {
    expect(faseDariTingkat('')).toBe('');
    expect(faseDariTingkat(null)).toBe('');
    expect(faseDariTingkat(undefined)).toBe('');
    expect(faseDariTingkat('99')).toBe('');
  });
});
