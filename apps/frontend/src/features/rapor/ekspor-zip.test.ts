import { describe, expect, it } from 'vitest';
import {
  ekstrakNamaBerkasDisposition,
  formatUkuranZip,
  namaFileZipFallback,
  persenKesiapanRapor,
  statusKesiapanRombel,
} from './ekspor-zip';

describe('formatUkuranZip', () => {
  it('memformat byte ke B, KB, MB, dan GB dengan koma Indonesia', () => {
    expect(formatUkuranZip(0)).toBe('0 B');
    expect(formatUkuranZip(512)).toBe('512 B');
    expect(formatUkuranZip(1536)).toBe('1,5 KB');
    expect(formatUkuranZip(5 * 1024 * 1024)).toBe('5,00 MB');
    expect(formatUkuranZip(2 * 1024 * 1024 * 1024)).toBe('2,00 GB');
  });
});

describe('ekstrakNamaBerkasDisposition & namaFileZipFallback', () => {
  it('membaca filename* UTF-8 dan filename biasa, atau jatuh ke fallback', () => {
    expect(
      ekstrakNamaBerkasDisposition("attachment; filename*=UTF-8''SMKTR_2026-2027_Ganjil.zip", 'bawaan.zip'),
    ).toBe('SMKTR_2026-2027_Ganjil.zip');
    expect(ekstrakNamaBerkasDisposition('attachment; filename="rapor-kelas-10.zip"', 'bawaan.zip')).toBe(
      'rapor-kelas-10.zip',
    );
    expect(ekstrakNamaBerkasDisposition(undefined, 'bawaan.zip')).toBe('bawaan.zip');
  });

  it('menyusun nama fallback bersih termasuk sufiks rombel bila dipilih', () => {
    expect(
      namaFileZipFallback({
        jenjang: 'SMKTR',
        kode_tahun_ajaran: '2026/2027',
        nama_semester: 'Semester Ganjil',
        nama_rombel: null,
      }),
    ).toBe('SMKTR_2026-2027_Semester-Ganjil.zip');
    expect(
      namaFileZipFallback({
        jenjang: 'SD',
        kode_tahun_ajaran: '2026/2027',
        nama_semester: 'Ganjil',
        nama_rombel: '1 A',
      }),
    ).toBe('SD_2026-2027_Ganjil_1-A.zip');
  });
});

describe('persenKesiapanRapor & statusKesiapanRombel', () => {
  it('menghitung persentase dan status kesiapan dengan tepat', () => {
    expect(persenKesiapanRapor(0, 0)).toBe(0);
    expect(persenKesiapanRapor(15, 20)).toBe(75);
    expect(statusKesiapanRombel({ total_siswa: 0, siap: 0, diproses: 0, belum_final: 0 })).toEqual({
      label: 'Tanpa siswa',
      warna: 'secondary',
    });
    expect(statusKesiapanRombel({ total_siswa: 20, siap: 20, diproses: 0, belum_final: 0 })).toEqual({
      label: 'Lengkap',
      warna: 'success',
    });
    expect(statusKesiapanRombel({ total_siswa: 20, siap: 10, diproses: 5, belum_final: 5 })).toEqual({
      label: 'Sebagian siap',
      warna: 'warning',
    });
    expect(statusKesiapanRombel({ total_siswa: 20, siap: 0, diproses: 4, belum_final: 16 })).toEqual({
      label: 'Sedang diproses',
      warna: 'warning',
    });
    expect(statusKesiapanRombel({ total_siswa: 20, siap: 0, diproses: 0, belum_final: 20 })).toEqual({
      label: 'Belum final',
      warna: 'secondary',
    });
  });
});
