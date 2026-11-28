import { describe, expect, it } from 'vitest';
import { pilihanNamaKelas, placeholderNamaKelas } from './template-kelas';

describe('template-kelas (ADM-11 dropdown nama kelas)', () => {
  const templates = [
    { nama_template: 'B', urutan: 2, is_active: true },
    { nama_template: 'A', urutan: 1, is_active: true },
    { nama_template: 'Lama', urutan: 3, is_active: false },
    { nama_template: 'Unggulan', urutan: 4, is_active: true },
  ];

  it('membentuk opsi dropdown urut urutan untuk non-SMK dan melewatkan template nonaktif', () => {
    const res = pilihanNamaKelas({ tingkat: '7', adaProgram: false, templates });
    expect(res).toEqual([
      { nilai: 'Kelas 7 A', label: 'Kelas 7 A' },
      { nilai: 'Kelas 7 B', label: 'Kelas 7 B' },
      { nilai: 'Kelas 7 Unggulan', label: 'Kelas 7 Unggulan' },
    ]);
  });

  it('menggabungkan peminatan huruf besar untuk SMK dan kosong sebelum peminatan diisi', () => {
    expect(pilihanNamaKelas({ tingkat: '10', programKeahlian: '', adaProgram: true, templates })).toEqual([]);
    const smk = pilihanNamaKelas({
      tingkat: '10',
      programKeahlian: 'tkr',
      adaProgram: true,
      templates: [{ nama_template: '1', urutan: 1, is_active: true }, { nama_template: '2', urutan: 2, is_active: true }],
    });
    expect(smk).toEqual([
      { nilai: 'Kelas 10 TKR 1', label: 'Kelas 10 TKR 1' },
      { nilai: 'Kelas 10 TKR 2', label: 'Kelas 10 TKR 2' },
    ]);
  });

  it('mode ubah mempertahankan nama kelas lama yang tidak ada di template aktif', () => {
    const res = pilihanNamaKelas({ tingkat: '7', adaProgram: false, templates, nilaiSaatIni: 'Kelas 7' });
    expect(res[0]).toEqual({ nilai: 'Kelas 7', label: 'Kelas 7 (saat ini)' });
    expect(res).toHaveLength(4);

    // Bila sudah cocok dengan salah satu template aktif, tidak diduplikasi.
    const cocok = pilihanNamaKelas({ tingkat: '7', adaProgram: false, templates, nilaiSaatIni: 'Kelas 7 A' });
    expect(cocok).toHaveLength(3);
  });

  it('placeholder mengikuti syarat tingkat, peminatan, dan ketersediaan template', () => {
    expect(placeholderNamaKelas('', '', false, 3)).toContain('Pilih tingkat');
    expect(placeholderNamaKelas('10', '', true, 3)).toContain('Isi peminatan');
    expect(placeholderNamaKelas('7', '', false, 0)).toContain('Belum ada template');
    expect(placeholderNamaKelas('7', '', false, 3)).toContain('Pilih nama kelas');
  });
});
