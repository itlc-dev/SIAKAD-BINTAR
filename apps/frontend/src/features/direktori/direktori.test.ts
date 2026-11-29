import { describe, expect, it } from 'vitest';
import { adaFilterAktif, FILTER_AWAL, keQueryDirektori, keteranganTendik, MAKS_CARI, ringkasMapel } from './direktori';

describe('keQueryDirektori', () => {
  it('filter kosong hanya mengirim paginasi', () => {
    expect(keQueryDirektori(FILTER_AWAL)).toEqual({ page: 1, limit: 20 });
  });

  it('memangkas spasi dan hanya mengirim filter yang terisi', () => {
    const q = keQueryDirektori({ cari: '  matematika ', jenis: 'GURU', jabatan: ' Wali Kelas ', halaman: 3, batas: 50 });
    expect(q).toEqual({ page: 3, limit: 50, q: 'matematika', jenis: 'GURU', jabatan: 'Wali Kelas' });
  });

  it('spasi saja dianggap kosong dan teks panjang dibatasi 100 karakter', () => {
    expect(keQueryDirektori({ ...FILTER_AWAL, cari: '   ' })).not.toHaveProperty('q');
    expect(keQueryDirektori({ ...FILTER_AWAL, cari: 'a'.repeat(250) }).q).toHaveLength(MAKS_CARI);
  });
});

describe('adaFilterAktif', () => {
  it('false pada filter awal dan spasi saja, true bila ada isian', () => {
    expect(adaFilterAktif(FILTER_AWAL)).toBe(false);
    expect(adaFilterAktif({ cari: '  ', jenis: '', jabatan: ' ' })).toBe(false);
    expect(adaFilterAktif({ cari: '', jenis: 'STAF', jabatan: '' })).toBe(true);
    expect(adaFilterAktif({ cari: 'bu', jenis: '', jabatan: '' })).toBe(true);
  });
});

describe('keteranganTendik', () => {
  it('menggabungkan jabatan dan bagian, melewati yang kosong', () => {
    expect(keteranganTendik({ jabatan: 'Staf TU', bagian: 'Kesiswaan' })).toBe('Staf TU · Kesiswaan');
    expect(keteranganTendik({ jabatan: null, bagian: 'Perpustakaan' })).toBe('Perpustakaan');
    expect(keteranganTendik({ jabatan: ' ', bagian: null })).toBe('-');
  });
});

describe('ringkasMapel', () => {
  it('guru: daftar mapel atau "-"; staf: kosong', () => {
    expect(ringkasMapel({ jenis: 'GURU', mata_pelajaran: ['Matematika', 'Fisika'] })).toBe('Matematika, Fisika');
    expect(ringkasMapel({ jenis: 'GURU', mata_pelajaran: [] })).toBe('-');
    expect(ringkasMapel({ jenis: 'STAF', mata_pelajaran: [] })).toBe('');
  });
});
