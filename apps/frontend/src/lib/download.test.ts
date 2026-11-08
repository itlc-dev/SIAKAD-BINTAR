import { describe, expect, it } from 'vitest';
import { buatCsv } from './download';
import { hariIni, tanggalIndonesia } from './format';

describe('buatCsv', () => {
  it('memberi tanda kutip pada sel berkoma, berkutip, atau berbaris baru', () => {
    expect(buatCsv([['a', 'b,c', 'd"e', 'f\ng']])).toBe('a,"b,c","d""e","f\ng"');
  });

  it('menetralkan awalan rumus agar tidak dieksekusi Excel', () => {
    expect(buatCsv([['=1+1', '+x', '-y', '@z', 'aman']])).toBe("'=1+1,'+x,'-y,'@z,aman");
  });

  it('baris dipisah CRLF dan angka dikonversi', () => {
    expect(buatCsv([['baris', 'kolom'], [12, 'nisn']])).toBe('baris,kolom\r\n12,nisn');
  });
});

describe('format tanggal', () => {
  it('tanggalIndonesia', () => {
    expect(tanggalIndonesia('2026-07-13')).toBe('13 Juli 2026');
    expect(tanggalIndonesia(null)).toBe('-');
    expect(tanggalIndonesia('bukan tanggal')).toBe('bukan tanggal');
  });

  it('hariIni berformat YYYY-MM-DD', () => {
    expect(hariIni()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
