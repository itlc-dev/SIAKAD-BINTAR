import { describe, expect, it } from 'vitest';
import type { TerapkanImporResult } from '@siakad/shared-types';
import { adalahBerkasImpor, adalahCsv, barisKesalahanCsv, ringkasanHasil } from './import-util';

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

describe('adalahBerkasImpor', () => {
  it('xlsx hanya menerima .xlsx (bukan .xls lama atau .csv)', () => {
    expect(adalahBerkasImpor('DATA SISWA DAPODIK 2026.xlsx', 'xlsx')).toBe(true);
    expect(adalahBerkasImpor('data.XLSX', 'xlsx')).toBe(true);
    expect(adalahBerkasImpor('data.xls', 'xlsx')).toBe(false);
    expect(adalahBerkasImpor('data.csv', 'xlsx')).toBe(false);
  });

  it('csv tetap hanya .csv', () => {
    expect(adalahBerkasImpor('siswa.csv', 'csv')).toBe(true);
    expect(adalahBerkasImpor('siswa.xlsx', 'csv')).toBe(false);
  });
});

describe('ringkasanHasil', () => {
  const dasar = { batch: {} as TerapkanImporResult['batch'], ditambah: 460, diperbarui: 0, dilewati: 6 };

  it('impor CSV: satu baris ringkasan', () => {
    expect(ringkasanHasil(dasar)).toEqual(['460 ditambah, 0 diperbarui, 6 dilewati (bergalat).']);
  });

  it('impor Dapodik: menambahkan orang tua dan penempatan, kejadian langka hanya bila ada', () => {
    const baris = ringkasanHasil({ ...dasar, ortu_ditambah: 920, ortu_diperbarui: 0, ditempatkan: 460, kelas_baru: 6, rombel_baru: 15, penempatan_dilewati: 0, tanpa_kelas: 0, tanpa_semester_aktif: 0 });
    expect(baris).toEqual([
      '460 ditambah, 0 diperbarui, 6 dilewati (bergalat).',
      'Orang tua: 920 ditambah, 0 diperbarui.',
      'Penempatan: 460 siswa ditempatkan ke rombel semester aktif (6 kelas dan 15 rombel baru dibuat).',
    ]);
  });

  it('melaporkan siswa yang tidak dipindahkan, tanpa kelas, dan tanpa semester aktif', () => {
    const baris = ringkasanHasil({ ...dasar, ortu_ditambah: 0, ortu_diperbarui: 0, ditempatkan: 0, penempatan_dilewati: 3, tanpa_kelas: 2, tanpa_semester_aktif: 5 });
    expect(baris).toEqual(expect.arrayContaining([
      '3 siswa sudah aktif di rombel lain pada semester ini dan tidak dipindahkan.',
      '2 siswa diimpor tanpa kelas (kolom kelas kosong).',
      '5 siswa belum ditempatkan karena belum ada semester aktif.',
    ]));
  });
});
