import { describe, expect, it } from 'vitest';
import { konfirmasiCocok, labelKonfirmasiSemester, ringkasanKenaikan, statusPeriodeSemester } from './naik-semester';

describe('naik-semester (K-14: BUG-053, BUG-112, BUG-114, PRM-16)', () => {
  const aktif = { id: 's-2', is_active: true, tgl_mulai: '2027-01-04' };

  it('membedakan semester LAMPAU, AKTIF, MENDATANG, dan NONAKTIF (setup awal)', () => {
    expect(statusPeriodeSemester({ id: 's-1', is_active: false, tgl_mulai: '2026-07-13' }, aktif)).toBe('LAMPAU');
    expect(statusPeriodeSemester(aktif, aktif)).toBe('AKTIF');
    expect(statusPeriodeSemester({ id: 's-3', is_active: false, tgl_mulai: '2027-07-12' }, aktif)).toBe('MENDATANG');
    expect(statusPeriodeSemester({ id: 's-1', is_active: false, tgl_mulai: '2026-07-13' }, null)).toBe('NONAKTIF');
  });

  it('label konfirmasi dan pencocokan tidak peka huruf besar/kecil serta spasi ujung', () => {
    const label = labelKonfirmasiSemester({ kode_tahun_ajaran: '2026/2027', semester_ke: 2 });
    expect(label).toBe('2026/2027 · Semester Genap');
    expect(konfirmasiCocok('  2026/2027 · semester genap ', label)).toBe(true);
    expect(konfirmasiCocok('2026/2027 · Semester Ganjil', label)).toBe(false);
  });

  it('meringkas rekap pemindahan siswa hasil sp_kenaikan_otomatis', () => {
    expect(ringkasanKenaikan({ DIPINDAH: 230, LULUS: 50 })).toBe('230 siswa dipindahkan, 50 siswa diluluskan');
    expect(ringkasanKenaikan({})).toBe('Tidak ada siswa aktif yang dipindahkan');
  });
});
