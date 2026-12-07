import type { LaporanHarianResponse, LaporanRingkasanKeuanganResponse } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  barisCsvHarian,
  barisCsvRingkasan,
  hariIniWib,
  jumlahNominalString,
  labelStatusShift,
  rentangBulanIniWib,
  tanggalKalenderSah,
  validasiRentangRingkasan,
} from './laporan';

describe('tanggal WIB', () => {
  it('hariIniWib memakai UTC+7, bukan zona perangkat', () => {
    expect(hariIniWib(new Date('2026-11-28T16:59:00.000Z'))).toBe('2026-11-28');
    expect(hariIniWib(new Date('2026-11-28T17:00:00.000Z'))).toBe('2026-11-29');
  });

  it('rentangBulanIniWib mengikuti bulan WIB termasuk Februari kabisat dan pergantian bulan oleh offset', () => {
    expect(rentangBulanIniWib(new Date('2026-11-15T03:00:00.000Z'))).toEqual({ dari: '2026-11-01', sampai: '2026-11-30' });
    expect(rentangBulanIniWib(new Date('2028-02-10T03:00:00.000Z'))).toEqual({ dari: '2028-02-01', sampai: '2028-02-29' });
    // 30 Nov 17:30 UTC sudah 1 Des 00:30 WIB.
    expect(rentangBulanIniWib(new Date('2026-11-30T17:30:00.000Z'))).toEqual({ dari: '2026-12-01', sampai: '2026-12-31' });
  });

  it('tanggalKalenderSah menolak tanggal fiktif dan format salah', () => {
    expect(tanggalKalenderSah('2026-02-28')).toBe(true);
    expect(tanggalKalenderSah('2026-02-30')).toBe(false);
    expect(tanggalKalenderSah('28-02-2026')).toBe(false);
    expect(tanggalKalenderSah('')).toBe(false);
  });
});

describe('validasiRentangRingkasan', () => {
  it('menerima rentang sah dan satu hari', () => {
    expect(validasiRentangRingkasan({ dari: '2026-11-01', sampai: '2026-11-30' })).toBeNull();
    expect(validasiRentangRingkasan({ dari: '2026-11-05', sampai: '2026-11-05' })).toBeNull();
  });

  it('menolak kosong, tanggal fiktif, dan rentang terbalik', () => {
    expect(validasiRentangRingkasan({ dari: '', sampai: '2026-11-30' })).toContain('wajib');
    expect(validasiRentangRingkasan({ dari: '2026-11-31', sampai: '2026-12-01' })).toContain('dari tidak valid');
    expect(validasiRentangRingkasan({ dari: '2026-11-10', sampai: '2026-11-01' })).toContain('tidak boleh sebelum');
  });
});

describe('label shift dan CSV', () => {
  it('labelStatusShift membedakan shift ditutup dan berjalan', () => {
    expect(labelStatusShift('TUTUP')).toEqual({ teks: 'Ditutup', warna: 'success' });
    expect(labelStatusShift('BUKA')).toEqual({ teks: 'Berjalan', warna: 'warning' });
  });

  it('barisCsvHarian memuat penanda masuk laporan dan angka eksak string', () => {
    const d: LaporanHarianResponse = {
      tanggal: '2026-11-28',
      ringkasan: { total_penerimaan: '150000.00', jumlah_transaksi: 2, jumlah_shift_tutup: 1, jumlah_shift_buka: 1 },
      per_shift: [
        {
          id_shift: 's1', nama_petugas: 'Rina', waktu_buka: '2026-11-28T01:00:00.000Z', waktu_tutup: '2026-11-28T09:00:00.000Z',
          saldo_awal: '100000.00', saldo_akhir: '250000.00', total_penerimaan: '150000.00', jumlah_transaksi: 2, status_shift: 'TUTUP',
          catatan_penutupan: null, masuk_laporan: true,
        },
        {
          id_shift: 's2', nama_petugas: 'Dewi', waktu_buka: '2026-11-28T02:00:00.000Z', waktu_tutup: null,
          saldo_awal: '0.00', saldo_akhir: null, total_penerimaan: '50000.00', jumlah_transaksi: 1, status_shift: 'BUKA',
          catatan_penutupan: null, masuk_laporan: false,
        },
      ],
      per_jenis: [{ jenis_tagihan: 'SPP', total: '150000.00', jumlah_transaksi: 2 }],
      catatan_shift_terbuka: 'Terdapat 1 shift kasir yang masih berjalan.',
    };
    const baris = barisCsvHarian(d);
    expect(baris[0]).toEqual(['Laporan Keuangan Harian', '2026-11-28']);
    expect(baris).toContainEqual(['150000.00', 2, 1, 1]);
    expect(baris).toContainEqual(['Dewi', '2026-11-28T02:00:00.000Z', '', '0.00', '', '50000.00', 1, 'BUKA', 'Tidak', '']);
    expect(baris[baris.length - 1]).toEqual(['SPP', '150000.00', 2]);
  });

  it('barisCsvRingkasan memuat tunggakan terbesar dengan nilai kosong menjadi string kosong', () => {
    const d: LaporanRingkasanKeuanganResponse = {
      dari: '2026-11-01', sampai: '2026-11-30', total_penerimaan: '500000.00', jumlah_transaksi: 5, total_tunggakan: '900000.00',
      jumlah_siswa_menunggak: 1, jumlah_dispensasi_aktif: 0,
      per_jenis: [{ jenis_tagihan: 'SPP', total: '500000.00', jumlah_transaksi: 5 }],
      tunggakan_terbesar: [
        { id_siswa: 'x', nama_siswa: 'Budi', nis: null, nama_rombel: null, jumlah_tagihan: 3, total_tunggakan: '900000.00', jatuh_tempo_terlama: '2026-08-10' },
      ],
    };
    const baris = barisCsvRingkasan(d);
    expect(baris[0]).toEqual(['Ringkasan Keuangan Unit', 'Periode 2026-11-01 s.d. 2026-11-30']);
    expect(baris).toContainEqual(['500000.00', 5, '900000.00', 1, 0]);
    expect(baris[baris.length - 1]).toEqual(['Budi', '', '', 3, '900000.00', '2026-08-10']);
  });

  it('jumlahNominalString menjumlahkan string desimal uang tanpa galat presisi', () => {
    expect(jumlahNominalString(['150000.50', '25000.50', '100000'])).toBe('275001');
    expect(jumlahNominalString(['100000.25', '50000.10'])).toBe('150000.35');
    expect(jumlahNominalString([])).toBe('0');
  });
});
