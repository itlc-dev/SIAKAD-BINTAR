import type { LaporanKeuanganYayasanResponse } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  barisCsvKeuanganYayasan,
  formatPersenKehadiran,
  formatPukulWib,
  formatTanggalPukulWib,
  hitungJumlahBulanInklusif,
  keQueryKeuangan,
  labelBulanPendek,
  rupiahMatriks,
  rupiahString,
  validasiFilterKeuangan,
} from './yayasan';

describe('rupiahString & rupiahMatriks', () => {
  it('memformat string desimal eksak tanpa galat floating-point', () => {
    expect(rupiahString('0')).toBe('Rp 0');
    expect(rupiahString('1500000')).toBe('Rp 1.500.000');
    expect(rupiahString('1500000.00')).toBe('Rp 1.500.000');
    expect(rupiahString('1500000.50')).toBe('Rp 1.500.000,50');
    expect(rupiahString('-250000')).toBe('-Rp 250.000');
    expect(rupiahString('999999999999999999')).toBe('Rp 999.999.999.999.999.999');
    expect(rupiahString(null)).toBe('-');
  });

  it('rupiahMatriks menampilkan strip untuk nol', () => {
    expect(rupiahMatriks('0')).toBe('-');
    expect(rupiahMatriks('0.00')).toBe('-');
    expect(rupiahMatriks('750000')).toBe('Rp 750.000');
  });
});

describe('format waktu WIB, persen, dan bulan', () => {
  it('mengonversi ISO UTC ke pukul WIB dengan tepat', () => {
    expect(formatPukulWib('2026-11-28T03:25:00.000Z')).toBe('10.25 WIB');
    expect(formatTanggalPukulWib('2026-11-28T17:05:00.000Z')).toBe('29 November 2026, 00.05 WIB');
  });

  it('memformat persen kehadiran dan label bulan', () => {
    expect(formatPersenKehadiran(94.5)).toBe('94,5%');
    expect(formatPersenKehadiran(null)).toBe('-');
    expect(labelBulanPendek('2026-11')).toBe('Nov 2026');
    expect(labelBulanPendek('2026-01')).toBe('Jan 2026');
  });
});

describe('validasiFilterKeuangan & keQueryKeuangan', () => {
  it('menerima filter tahun sah dan rentang tanggal <= 36 bulan', () => {
    expect(validasiFilterKeuangan({ tahun: '2026', dari: '', sampai: '' })).toBeNull();
    expect(validasiFilterKeuangan({ tahun: '', dari: '2026-01-01', sampai: '2026-12-31' })).toBeNull();
    expect(hitungJumlahBulanInklusif('2026-01-01', '2026-12-31')).toBe(12);
  });

  it('menolak tahun di luar rentang, tanggal terbalik, dan rentang > 36 bulan', () => {
    expect(validasiFilterKeuangan({ tahun: '1999', dari: '', sampai: '' })).toContain('2000');
    expect(validasiFilterKeuangan({ tahun: '', dari: '2026-12-01', sampai: '2026-01-01' })).toContain('melebihi');
    expect(validasiFilterKeuangan({ tahun: '', dari: '2023-01-01', sampai: '2026-01-01' })).toContain('36 bulan');
  });

  it('keQueryKeuangan memprioritaskan rentang tanggal bila diisi', () => {
    expect(keQueryKeuangan({ tahun: '2026', dari: '', sampai: '' })).toEqual({ tahun: 2026 });
    expect(keQueryKeuangan({ tahun: '2026', dari: '2026-07-01', sampai: '2026-11-30' })).toEqual({
      dari: '2026-07-01',
      sampai: '2026-11-30',
    });
  });
});

describe('barisCsvKeuanganYayasan', () => {
  it('menghasilkan bagian rekap per jenjang, baris total, dan tren bulanan', () => {
    const sampel: LaporanKeuanganYayasanResponse = {
      tahun: 2026,
      dari: '2026-01-01',
      sampai: '2026-02-28',
      diperbarui_pada: '2026-11-28T10:00:00.000Z',
      ringkasan: { total_pendapatan: '5000000', total_tunggakan: '1000000', total_siswa_menunggak: 4, jumlah_transaksi: 20 },
      per_jenjang: [
        { jenjang: 'SD', nama_jenjang: 'SD Bina Taruna', pendapatan: '5000000', tunggakan: '1000000', siswa_menunggak: 4, jumlah_transaksi: 20 },
      ],
      tren_bulanan: [
        {
          bulan: '2026-01',
          total: '5000000',
          per_jenjang: { SD: '5000000', SMP: '0', MTS: '0', SMA: '0', SMKTR: '0', SMKBM: '0', DEMO: '0' },
        },
      ],
    };
    const baris = barisCsvKeuanganYayasan(sampel);
    expect(baris[0]).toEqual(['Laporan Keuangan Yayasan', 'Periode 2026-01-01 s.d. 2026-02-28']);
    expect(baris).toContainEqual(['TOTAL', 'Seluruh Yayasan', '5000000', '1000000', 4, 20]);
    expect(baris[baris.length - 1]).toEqual(['2026-01', '5000000', '0', '0', '0', '0', '0', '0', '5000000']);
  });
});
