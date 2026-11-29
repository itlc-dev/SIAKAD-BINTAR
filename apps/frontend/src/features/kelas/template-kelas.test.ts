import { formatNamaTahunAjaran, validasiKodeTahunAjaran } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { parsePilihanPosisiTemplate, pilihanNamaKelas, pilihanNamaRombel, placeholderNamaKelas, placeholderNamaRombel } from './template-kelas';

describe('template-kelas (ADM-12 dropdown nama rombel & urutan template)', () => {
  const templates = [
    { nama_template: 'B', urutan: 2, is_active: true },
    { nama_template: 'A', urutan: 1, is_active: true },
    { nama_template: 'Lama', urutan: 3, is_active: false },
    { nama_template: 'Unggulan', urutan: 4, is_active: true },
  ];

  it('membentuk opsi dropdown nama rombel urut urutan untuk non-SMK dan melewatkan template nonaktif', () => {
    const res = pilihanNamaRombel({ tingkat: '7', adaProgram: false, templates });
    expect(res).toEqual([
      { nilai: '7-A', label: '7-A' },
      { nilai: '7-B', label: '7-B' },
      { nilai: '7-Unggulan', label: '7-Unggulan' },
    ]);
  });

  it('menggabungkan peminatan huruf besar untuk SMK pada nama rombel dan kosong sebelum peminatan diisi', () => {
    expect(pilihanNamaRombel({ tingkat: '10', programKeahlian: '', adaProgram: true, templates })).toEqual([]);
    const smk = pilihanNamaRombel({
      tingkat: '10',
      programKeahlian: 'tkr',
      adaProgram: true,
      templates: [{ nama_template: '1', urutan: 1, is_active: true }, { nama_template: '2', urutan: 2, is_active: true }],
    });
    expect(smk).toEqual([
      { nilai: '10-TKR-1', label: '10-TKR-1' },
      { nilai: '10-TKR-2', label: '10-TKR-2' },
    ]);
  });

  it('mode ubah mempertahankan nama rombel lama yang tidak ada di template aktif', () => {
    const res = pilihanNamaRombel({ tingkat: '7', adaProgram: false, templates, nilaiSaatIni: '7-Khusus' });
    expect(res[0]).toEqual({ nilai: '7-Khusus', label: '7-Khusus (saat ini)' });
    expect(res).toHaveLength(4);

    // Bila sudah cocok dengan salah satu template aktif, tidak diduplikasi.
    const cocok = pilihanNamaRombel({ tingkat: '7', adaProgram: false, templates, nilaiSaatIni: '7-A' });
    expect(cocok).toHaveLength(3);
  });

  it('placeholder rombel mengikuti syarat kelas terpilih dan ketersediaan template', () => {
    expect(placeholderNamaRombel(false, 3)).toContain('Pilih kelas');
    expect(placeholderNamaRombel(true, 0)).toContain('Belum ada template rombel');
    expect(placeholderNamaRombel(true, 3)).toContain('Pilih nama rombel');
  });

  it('parsePilihanPosisiTemplate mengurai TETAP, ATAS, BAWAH, dan TUKAR:<id>', () => {
    expect(parsePilihanPosisiTemplate('TETAP')).toEqual({});
    expect(parsePilihanPosisiTemplate('ATAS')).toEqual({ posisi: 'ATAS' });
    expect(parsePilihanPosisiTemplate('BAWAH')).toEqual({ posisi: 'BAWAH' });
    expect(parsePilihanPosisiTemplate('TUKAR:tpl-2')).toEqual({ posisi: 'TUKAR', tukar_dengan_id: 'tpl-2' });
  });

  it('validasiKodeTahunAjaran dan formatNamaTahunAjaran menegakkan format XXXX/XXXX dan template nama otomatis', () => {
    expect(validasiKodeTahunAjaran('2026/2027')).toBeNull();
    expect(validasiKodeTahunAjaran('2026/2028')).toMatch(/2026\/2027/);
    expect(validasiKodeTahunAjaran('abc')).toMatch(/XXXX\/XXXX/);
    expect(formatNamaTahunAjaran('2026/2027', '2026-07-13', '2027-06-19')).toBe('Tahun Ajaran 2026/2027 (13 Juli 2026 - 19 Juni 2027)');
    expect(formatNamaTahunAjaran('2026/2027', '', '')).toBe('Tahun Ajaran 2026/2027');
  });

  it('helper lama pilihanNamaKelas & placeholderNamaKelas tetap kompatibel', () => {
    expect(pilihanNamaKelas({ tingkat: '7', adaProgram: false, templates })).toHaveLength(3);
    expect(placeholderNamaKelas('', '', false, 3)).toContain('Pilih tingkat');
  });
});
