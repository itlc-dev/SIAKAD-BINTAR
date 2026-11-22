import { describe, expect, it } from 'vitest';
import { jenisDariForm, jenisKeForm, LAINNYA, periksaRuangan } from './ruangan-form';

describe('jenis ruangan', () => {
  it('jenis baku menjadi pilihan; jenis lain menjadi "Lainnya" + isian', () => {
    expect(jenisKeForm('lab')).toEqual({ jenis: 'Lab', jenis_lain: '' });
    expect(jenisKeForm('Ruang Musik')).toEqual({ jenis: LAINNYA, jenis_lain: 'Ruang Musik' });
    expect(jenisKeForm(null)).toEqual({ jenis: '', jenis_lain: '' });
  });
  it('bolak-balik ke nilai API', () => {
    expect(jenisDariForm('Aula', '')).toBe('Aula');
    expect(jenisDariForm(LAINNYA, ' Ruang Musik ')).toBe('Ruang Musik');
    expect(jenisDariForm(LAINNYA, '  ')).toBeNull();
    expect(jenisDariForm('', 'x')).toBeNull();
  });
});

describe('periksaRuangan', () => {
  const dasar = { jenis: '', jenis_lain: '', kondisi: '', keterangan_kondisi: '' };
  it('form kosong lolos (semua opsional)', () => expect(periksaRuangan(dasar)).toEqual([]));
  it('"Lainnya" wajib berisi dan maksimal 30 karakter (sama dengan server, BUG-089)', () => {
    expect(periksaRuangan({ ...dasar, jenis: LAINNYA })[0]?.field).toBe('jenis_lain');
    expect(periksaRuangan({ ...dasar, jenis: LAINNYA, jenis_lain: 'x'.repeat(31) })[0]?.field).toBe('jenis_lain');
    expect(periksaRuangan({ ...dasar, jenis: LAINNYA, jenis_lain: 'x'.repeat(30) })).toEqual([]);
  });
  it('kondisi hanya BAIK atau TIDAK BAIK', () => {
    expect(periksaRuangan({ ...dasar, kondisi: 'BAIK' })).toEqual([]);
    expect(periksaRuangan({ ...dasar, kondisi: 'lumayan' })[0]?.field).toBe('kondisi');
  });
});
