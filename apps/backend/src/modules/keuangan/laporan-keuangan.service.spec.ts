import 'reflect-metadata';
import { UnprocessableEntityException } from '@nestjs/common';
import { ROLES } from '../../common/guards/access';
import { KeuanganController } from './keuangan.controller';
import {
  hariIniWib, keDesimal, keSen, LaporanKeuanganService, rentangBulanIniWib, senKeDesimal, validasiTanggalKalender,
} from './laporan-keuangan.service';

interface MockHarianOpsi {
  shiftTutup?: Record<string, unknown>[];
  shiftBuka?: Record<string, unknown>[];
  perJenisBayar?: Record<string, unknown>[];
}

interface MockRingkasanOpsi {
  perJenis?: Record<string, unknown>[];
  ringkasTunggakan?: { total_tunggakan: unknown; jumlah_siswa_menunggak: number };
  dispensasi?: { jumlah: number };
  tunggakanTerbesar?: Record<string, unknown>[];
}

function buatHarian(o: MockHarianOpsi = {}) {
  const sql: string[] = [];
  const db = {
    $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
      const teks = s.join('?').replace(/\s+/g, ' ');
      sql.push(`${teks}|${v.join(',')}`);
      if (teks.includes('FROM laporan_keuangan_harian')) return o.shiftTutup ?? [];
      if (teks.includes("sk.status_shift = 'BUKA'")) return o.shiftBuka ?? [];
      if (teks.includes('FROM pembayaran p')) return o.perJenisBayar ?? [];
      return [];
    },
  };
  return { svc: new LaporanKeuanganService({ db } as never), sql };
}

function buatRingkasan(o: MockRingkasanOpsi = {}) {
  const sql: string[] = [];
  const db = {
    $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
      const teks = s.join('?').replace(/\s+/g, ' ');
      sql.push(`${teks}|${v.join(',')}`);
      if (teks.includes('FROM pembayaran p')) return o.perJenis ?? [];
      if (teks.includes('FROM hak_akses_kartu_ujian')) return [o.dispensasi ?? { jumlah: 0 }];
      if (teks.includes('GROUP BY s.id')) return o.tunggakanTerbesar ?? [];
      if (teks.includes('count(DISTINCT t.id_siswa)')) return [o.ringkasTunggakan ?? { total_tunggakan: '0', jumlah_siswa_menunggak: 0 }];
      return [];
    },
  };
  return { svc: new LaporanKeuanganService({ db } as never), sql };
}

describe('LaporanKeuanganService: helper desimal & tanggal WIB', () => {
  it('keSen / senKeDesimal / keDesimal menjaga presisi 2 angka tanpa drift float', () => {
    expect(keSen('150000.10') + keSen('250000.20')).toBe(40000030n);
    expect(senKeDesimal(40000030n)).toBe('400000.30');
    expect(keDesimal(null)).toBe('0.00');
    expect(keDesimal('125000')).toBe('125000.00');
    expect(keDesimal(75000.5)).toBe('75000.50');
    expect(keDesimal('-500.25')).toBe('-500.25');
  });

  it('hariIniWib dan rentangBulanIniWib mengikuti zona WIB (UTC+7)', () => {
    // 27 Nov 2026 18:30 UTC = 28 Nov 2026 01:30 WIB
    const d = new Date('2026-11-27T18:30:00Z');
    expect(hariIniWib(d)).toBe('2026-11-28');
    expect(rentangBulanIniWib(d)).toEqual({ dari: '2026-11-01', sampai: '2026-11-30' });
    // Februari tahun kabisat
    expect(rentangBulanIniWib(new Date('2024-02-10T05:00:00Z'))).toEqual({ dari: '2024-02-01', sampai: '2024-02-29' });
  });

  it('validasiTanggalKalender menolak tanggal fiktif dengan 422', () => {
    expect(validasiTanggalKalender('2026-11-28', 'tanggal')).toBe('2026-11-28');
    expect(() => validasiTanggalKalender('2026-02-30', 'tanggal')).toThrow(UnprocessableEntityException);
  });
});

describe('LaporanKeuanganService.laporanHarian (KSR-07A)', () => {
  const sekarang = new Date('2026-11-27T18:30:00Z'); // 2026-11-28 WIB

  it('bawaan tanggal = hari ini WIB; hari kosong mengembalikan nol dan tanpa catatan shift terbuka', async () => {
    const { svc } = buatHarian();
    const res = await svc.laporanHarian({}, sekarang);
    expect(res.data).toEqual({
      tanggal: '2026-11-28',
      ringkasan: { total_penerimaan: '0.00', jumlah_transaksi: 0, jumlah_shift_tutup: 0, jumlah_shift_buka: 0 },
      per_shift: [],
      per_jenis: [],
      catatan_shift_terbuka: null,
    });
  });

  it('memisahkan shift TUTUP (masuk laporan) dari shift BUKA (tidak dihitung ke ringkasan + ada catatan peringatan)', async () => {
    const { svc } = buatHarian({
      shiftTutup: [
        {
          id_shift: 'sh-1', nama_petugas: 'Siti Kasir',
          waktu_buka: new Date('2026-11-28T01:00:00Z'), waktu_tutup: new Date('2026-11-28T06:00:00Z'),
          saldo_awal: '100000.00', saldo_akhir: '550000.00', total_penerimaan: '450000.00',
          jumlah_transaksi: 3, status_shift: 'TUTUP', catatan_penutupan: null,
          rincian_per_jenis: { 'SPP Bulanan': 300000, 'Uang Kegiatan': 150000 },
        },
        {
          id_shift: 'sh-2', nama_petugas: 'Budi Kasir',
          waktu_buka: new Date('2026-11-28T06:15:00Z'), waktu_tutup: new Date('2026-11-28T09:00:00Z'),
          saldo_awal: '50000', saldo_akhir: '200000', total_penerimaan: '150000.50',
          jumlah_transaksi: 1, status_shift: 'TUTUP', catatan_penutupan: 'Selisih 50 sen pembulatan',
          rincian_per_jenis: { 'SPP Bulanan': 150000.5 },
        },
      ],
      shiftBuka: [
        {
          id_shift: 'sh-3', nama_petugas: 'Rina Kasir',
          waktu_buka: new Date('2026-11-28T09:10:00Z'), waktu_tutup: null,
          saldo_awal: '100000', saldo_akhir: null, total_penerimaan: '200000',
          jumlah_transaksi: 2, status_shift: 'BUKA', catatan_penutupan: null,
        },
      ],
      perJenisBayar: [
        { jenis_tagihan: 'SPP Bulanan', total: '450000.50', jumlah_transaksi: 3 },
        { jenis_tagihan: 'Uang Kegiatan', total: '150000.00', jumlah_transaksi: 1 },
      ],
    });

    const res = await svc.laporanHarian({ tanggal: '2026-11-28' }, sekarang);
    // Total penerimaan hanya dari sh-1 + sh-2 (sh-3 BUKA tidak ikut).
    expect(res.data.ringkasan).toEqual({
      total_penerimaan: '600000.50',
      jumlah_transaksi: 4,
      jumlah_shift_tutup: 2,
      jumlah_shift_buka: 1,
    });
    expect(res.data.per_shift).toHaveLength(3);
    expect(res.data.per_shift[0]).toMatchObject({ id_shift: 'sh-1', status_shift: 'TUTUP', masuk_laporan: true, total_penerimaan: '450000.00' });
    expect(res.data.per_shift[1]).toMatchObject({ id_shift: 'sh-2', status_shift: 'TUTUP', masuk_laporan: true, total_penerimaan: '150000.50' });
    expect(res.data.per_shift[2]).toMatchObject({
      id_shift: 'sh-3', nama_petugas: 'Rina Kasir', status_shift: 'BUKA', masuk_laporan: false, waktu_tutup: null, saldo_akhir: null, total_penerimaan: '200000.00',
    });
    expect(res.data.per_jenis).toEqual([
      { jenis_tagihan: 'SPP Bulanan', total: '450000.50', jumlah_transaksi: 3 },
      { jenis_tagihan: 'Uang Kegiatan', total: '150000.00', jumlah_transaksi: 1 },
    ]);
    expect(res.data.catatan_shift_terbuka).toContain('1 shift kasir yang masih berjalan');
  });

  it('menolak tanggal kalender tidak sah (422)', async () => {
    const { svc } = buatHarian();
    await expect(svc.laporanHarian({ tanggal: '2026-02-31' }, sekarang)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe('LaporanKeuanganService.laporanRingkasan (KSR-07A)', () => {
  const sekarang = new Date('2026-11-28T04:00:00Z');

  it('mengembalikan ringkasan penerimaan periode bulan berjalan, tunggakan, dispensasi aktif, dan tunggakan terbesar', async () => {
    const { svc } = buatRingkasan({
      perJenis: [
        { jenis_tagihan: 'SPP Bulanan', total: '3500000.00', jumlah_transaksi: 14 },
        { jenis_tagihan: 'Uang Praktikum', total: '750000.00', jumlah_transaksi: 5 },
      ],
      ringkasTunggakan: { total_tunggakan: '1850000.00', jumlah_siswa_menunggak: 6 },
      dispensasi: { jumlah: 2 },
      tunggakanTerbesar: [
        {
          id_siswa: 's-1', nama_siswa: 'Ahmad Fauzi', nis: '2026001', nama_rombel: '10-A',
          jumlah_tagihan: 3, total_tunggakan: '750000.00', jatuh_tempo_terlama: new Date('2026-09-10T00:00:00Z'),
        },
      ],
    });

    const res = await svc.laporanRingkasan({}, sekarang);
    expect(res.data).toEqual({
      dari: '2026-11-01',
      sampai: '2026-11-30',
      total_penerimaan: '4250000.00',
      jumlah_transaksi: 19,
      total_tunggakan: '1850000.00',
      jumlah_siswa_menunggak: 6,
      jumlah_dispensasi_aktif: 2,
      per_jenis: [
        { jenis_tagihan: 'SPP Bulanan', total: '3500000.00', jumlah_transaksi: 14 },
        { jenis_tagihan: 'Uang Praktikum', total: '750000.00', jumlah_transaksi: 5 },
      ],
      tunggakan_terbesar: [
        {
          id_siswa: 's-1', nama_siswa: 'Ahmad Fauzi', nis: '2026001', nama_rombel: '10-A',
          jumlah_tagihan: 3, total_tunggakan: '750000.00', jatuh_tempo_terlama: '2026-09-10',
        },
      ],
    });
  });

  it('menolak rentang terbalik (sampai < dari) dan tanggal tidak valid dengan 422', async () => {
    const { svc } = buatRingkasan();
    await expect(svc.laporanRingkasan({ dari: '2026-11-20', sampai: '2026-11-10' }, sekarang)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.laporanRingkasan({ dari: '2026-04-31', sampai: '2026-05-01' }, sekarang)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe('KeuanganController @Roles laporan (KSR-07A)', () => {
  const peran = (metode: keyof KeuanganController): string[] =>
    Reflect.getMetadata(ROLES, KeuanganController.prototype[metode] as object) ?? [];

  it('hanya BENDAHARA, KEPALA_SEKOLAH, dan ADMIN_JENJANG yang boleh mengakses laporan harian dan ringkasan', () => {
    expect(peran('laporanHarian')).toEqual(['BENDAHARA', 'KEPALA_SEKOLAH', 'ADMIN_JENJANG']);
    expect(peran('laporanRingkasan')).toEqual(['BENDAHARA', 'KEPALA_SEKOLAH', 'ADMIN_JENJANG']);
    expect(peran('laporanHarian')).not.toContain('STAF_TU');
    expect(peran('laporanRingkasan')).not.toContain('KASIR');
  });
});
