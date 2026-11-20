import { describe, expect, it } from 'vitest';
import {
  bodyDispensasi, bolehDispensasi, hariTerakhirBerlaku, keadaanKartu, labelKe, labelPilihanHari, periksaDispensasi, pilihanHari, pilihanUnik, tanggalWib,
} from './dispensasi';

// 2026-11-18 10.00 WIB = 03.00 UTC.
const SEKARANG = new Date('2026-11-18T03:00:00.000Z');

describe('pilihan lama dispensasi (keputusan tim: 1-7 hari, lalu diperpanjang)', () => {
  it('tujuh pilihan, N hari = sampai akhir hari ke-N dengan hari ini sebagai hari pertama', () => {
    const p = pilihanHari(SEKARANG, '2026-12-31', 7);
    expect(p.map((x) => x.hari)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(p[0]!.sampaiTanggal).toBe('2026-11-18');
    expect(p[6]!.sampaiTanggal).toBe('2026-11-24');
    expect(labelPilihanHari(p[2]!)).toBe('3 hari (sampai 20 November 2026)');
  });

  it('batas dari konfigurasi memangkas pilihan; null memakai 7', () => {
    expect(pilihanHari(SEKARANG, '2026-12-31', 3).map((x) => x.hari)).toEqual([1, 2, 3]);
    expect(pilihanHari(SEKARANG, '2026-12-31', null)).toHaveLength(7);
  });

  it('tengah malam WIB: hari ini dihitung menurut WIB, bukan UTC', () => {
    // 2026-11-18 23.30 UTC = 19 Nov 06.30 WIB
    expect(tanggalWib(new Date('2026-11-18T23:30:00.000Z'))).toBe('2026-11-19');
    expect(pilihanHari(new Date('2026-11-18T23:30:00.000Z'), '2026-12-31', 7)[0]!.sampaiTanggal).toBe('2026-11-19');
  });

  it('dipotong hari terakhir periode ujian; pilihan yang sama setelah dipotong tidak diulang; periode berakhir = kosong', () => {
    const p = pilihanHari(SEKARANG, '2026-11-20', 7);
    expect(p[2]!.dipotong).toBe(false); // 3 hari = 20 Nov
    expect(p[3]!.dipotong).toBe(true);
    expect(p[3]!.sampaiTanggal).toBe('2026-11-20');
    expect(labelPilihanHari(p[3]!)).toContain('akhir periode ujian');
    expect(pilihanUnik(p).map((x) => x.hari)).toEqual([1, 2, 3]);
    expect(pilihanHari(SEKARANG, '2026-11-17', 7)).toEqual([]);
  });
});

describe('keadaan kartu dan form dispensasi (KSR-03)', () => {
  it('empat keadaan; form hanya untuk menunggak atau dispensasi berakhir (perpanjangan)', () => {
    expect(keadaanKartu({ status_akses: 'REGULAR_UNLOCKED' })).toBe('LUNAS');
    expect(keadaanKartu({ status_akses: 'BLOCKED' })).toBe('MENUNGGAK');
    expect(keadaanKartu({ status_akses: 'TEMPORARY_OVERRIDE' })).toBe('AKTIF');
    expect(keadaanKartu({ status_akses: 'EXPIRED_OVERRIDE' })).toBe('BERAKHIR');
    expect(['REGULAR_UNLOCKED', 'TEMPORARY_OVERRIDE'].map((s) => bolehDispensasi({ status_akses: s as never }))).toEqual([false, false]);
    expect(['BLOCKED', 'EXPIRED_OVERRIDE'].map((s) => bolehDispensasi({ status_akses: s as never }))).toEqual([true, true]);
  });

  it('validasi: lama dan alasan wajib', () => {
    expect(periksaDispensasi(null, 'abc')).toMatch(/lama/);
    expect(periksaDispensasi(3, '  ')).toMatch(/Alasan/);
    expect(periksaDispensasi(3, 'ab')).toMatch(/minimal 3/);
    expect(periksaDispensasi(3, 'x'.repeat(501))).toMatch(/maksimal 500/);
    expect(periksaDispensasi(3, 'Menunggu gaji')).toBeNull();
  });

  it('body: alasan dirapikan, periode ikut dikirim; label dispensasi ke-N', () => {
    expect(bodyDispensasi('s-1', 'p-1', 5, '  Menunggu gaji ')).toEqual({ id_siswa: 's-1', id_periode_ujian: 'p-1', hari: 5, alasan_dispensasi: 'Menunggu gaji' });
    expect(labelKe(0)).toBeNull();
    expect(labelKe(2)).toBe('Dispensasi ke-2');
  });

  it('hari terakhir berlaku dari batas eksklusif 00.00 WIB', () => {
    // 19 Nov 00.00 WIB = 18 Nov 17.00 UTC: hari terakhir = 18 November
    expect(hariTerakhirBerlaku('2026-11-18T17:00:00.000Z')).toBe('18 November 2026');
  });
});
