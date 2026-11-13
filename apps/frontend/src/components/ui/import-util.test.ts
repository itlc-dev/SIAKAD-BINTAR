import { describe, expect, it } from 'vitest';
import { adalahCsv, barisKesalahanCsv } from './import-util';

describe('adalahCsv (BUG-007)', () => {
  it('hanya .csv, tanpa membedakan huruf besar-kecil', () => {
    expect(adalahCsv('siswa.csv')).toBe(true);
    expect(adalahCsv('SISWA.CSV')).toBe(true);
    expect(adalahCsv('siswa.xlsx')).toBe(false);
    expect(adalahCsv('siswa.csv.exe')).toBe(false);
  });
});

describe('barisKesalahanCsv', () => {
  it('memuat nomor baris dan galat, tanpa isi baris (bisa memuat NIK atau nama)', () => {
    const baris = barisKesalahanCsv([{ no_baris: 12, data: { nisn: '3100000001', nama_lengkap: 'Budi' }, galat: ['nisn sudah dipakai', 'tanggal_lahir wajib diisi'] }]);
    expect(baris).toEqual([['baris', 'galat'], [12, 'nisn sudah dipakai; tanggal_lahir wajib diisi']]);
    expect(JSON.stringify(baris)).not.toContain('3100000001');
  });
});
