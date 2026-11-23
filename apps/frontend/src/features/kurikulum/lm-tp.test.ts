import { describe, expect, it } from 'vitest';
import { labelSebaranTp, peringatanTp, pratinjauKalimat } from './lm-tp';

describe('ADM-16: bantu LM dan TP (BUG-105)', () => {
  it('pratinjau kalimat memakai deskripsi TP yang dirapikan; kosong tanpa pratinjau', () => {
    expect(pratinjauKalimat('  membandingkan bilangan  ')).toBe('Menunjukkan penguasaan yang baik dalam membandingkan bilangan.');
    expect(pratinjauKalimat('   ')).toBe('');
  });

  it('peringatan ubah dan hapus hanya muncul untuk TP yang sudah dinilai, dengan jumlah nilainya', () => {
    expect(peringatanTp({ jumlah_nilai: 0 }, 'ubah')).toBe('');
    expect(peringatanTp({ jumlah_nilai: 0 }, 'hapus')).toBe('');
    expect(peringatanTp({ jumlah_nilai: 24 }, 'ubah')).toMatch(/24 nilai.*mengubah arti nilai/);
    expect(peringatanTp({ jumlah_nilai: 24 }, 'hapus')).toMatch(/24 nilai dan tidak bisa dihapus/);
  });

  it('label sebaran: terpusat bila tanpa rombel, khusus rombel bila ada', () => {
    expect(labelSebaranTp({ id_rombel: null, nama_rombel: null })).toBe('Terpusat');
    expect(labelSebaranTp({ id_rombel: 'r-1', nama_rombel: '6-A' })).toBe('Khusus 6-A');
  });
});
