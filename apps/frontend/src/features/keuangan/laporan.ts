import type { LaporanHarianResponse, LaporanRingkasanKeuanganResponse, StatusShift } from '@siakad/shared-types';

/**
 * Logika murni KSR-07A Laporan Keuangan Unit (tanpa React dan tanpa `window`). Angka uang dari server berupa string desimal
 * eksak (PLAN §7.2): format tampilan ada di `yayasan.ts` (`rupiahString`), di sini hanya tanggal, validasi filter, dan CSV.
 */
const ZONA_WIB_MS = 7 * 60 * 60 * 1000;
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

/** Tanggal hari ini `YYYY-MM-DD` menurut WIB (UTC+7), bebas zona waktu perangkat. */
export function hariIniWib(sekarang: Date = new Date()): string {
  return new Date(sekarang.getTime() + ZONA_WIB_MS).toISOString().slice(0, 10);
}

/** Awal dan akhir bulan berjalan menurut WIB, sama dengan bawaan server. */
export function rentangBulanIniWib(sekarang: Date = new Date()): { dari: string; sampai: string } {
  const wib = new Date(sekarang.getTime() + ZONA_WIB_MS);
  const tahun = wib.getUTCFullYear();
  const bulan = wib.getUTCMonth() + 1;
  const bln = String(bulan).padStart(2, '0');
  const akhir = new Date(Date.UTC(tahun, bulan, 0)).getUTCDate();
  return { dari: `${tahun}-${bln}-01`, sampai: `${tahun}-${bln}-${String(akhir).padStart(2, '0')}` };
}

/** `YYYY-MM-DD` yang benar-benar ada di kalender (menolak mis. `2026-02-30`). */
export function tanggalKalenderSah(nilai: string): boolean {
  if (!POLA_TANGGAL.test(nilai)) return false;
  const d = new Date(`${nilai}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === nilai;
}

export interface FilterRingkasan {
  dari: string;
  sampai: string;
}

/** Validasi klien filter ringkasan. Server tetap penentu. Mengembalikan pesan galat atau `null`. */
export function validasiRentangRingkasan(f: FilterRingkasan): string | null {
  const dari = f.dari.trim();
  const sampai = f.sampai.trim();
  if (!dari || !sampai) return 'Tanggal dari dan sampai wajib diisi';
  if (!tanggalKalenderSah(dari)) return 'Tanggal dari tidak valid';
  if (!tanggalKalenderSah(sampai)) return 'Tanggal sampai tidak valid';
  if (sampai < dari) return 'Tanggal sampai tidak boleh sebelum tanggal dari';
  return null;
}

export function labelStatusShift(status: StatusShift): { teks: string; warna: 'success' | 'warning' } {
  return status === 'TUTUP' ? { teks: 'Ditutup', warna: 'success' } : { teks: 'Berjalan', warna: 'warning' };
}

/** Baris CSV laporan harian: ringkasan, per shift (termasuk penanda shift berjalan), dan per jenis tagihan. */
export function barisCsvHarian(d: LaporanHarianResponse): (string | number)[][] {
  return [
    ['Laporan Keuangan Harian', d.tanggal],
    [],
    ['RINGKASAN (hanya shift yang sudah ditutup)'],
    ['Total Penerimaan (Rp)', 'Jumlah Transaksi', 'Shift Ditutup', 'Shift Berjalan'],
    [d.ringkasan.total_penerimaan, d.ringkasan.jumlah_transaksi, d.ringkasan.jumlah_shift_tutup, d.ringkasan.jumlah_shift_buka],
    [],
    ['PER SHIFT'],
    ['Petugas', 'Waktu Buka', 'Waktu Tutup', 'Saldo Awal (Rp)', 'Saldo Akhir (Rp)', 'Penerimaan (Rp)', 'Transaksi', 'Status', 'Masuk Laporan', 'Catatan Penutupan'],
    ...d.per_shift.map((s) => [
      s.nama_petugas, s.waktu_buka, s.waktu_tutup ?? '', s.saldo_awal, s.saldo_akhir ?? '', s.total_penerimaan, s.jumlah_transaksi,
      s.status_shift, s.masuk_laporan ? 'Ya' : 'Tidak', s.catatan_penutupan ?? '',
    ]),
    [],
    ['PER JENIS TAGIHAN'],
    ['Jenis Tagihan', 'Total (Rp)', 'Jumlah Transaksi'],
    ...d.per_jenis.map((j) => [j.jenis_tagihan, j.total, j.jumlah_transaksi]),
  ];
}

/** Baris CSV ringkasan periode: rekap penerimaan, per jenis tagihan, dan siswa tunggakan terbesar. */
export function barisCsvRingkasan(d: LaporanRingkasanKeuanganResponse): (string | number)[][] {
  return [
    ['Ringkasan Keuangan Unit', `Periode ${d.dari} s.d. ${d.sampai}`],
    [],
    ['RINGKASAN'],
    ['Total Penerimaan (Rp)', 'Jumlah Transaksi', 'Total Tunggakan (Rp)', 'Siswa Menunggak', 'Dispensasi Kartu Aktif'],
    [d.total_penerimaan, d.jumlah_transaksi, d.total_tunggakan, d.jumlah_siswa_menunggak, d.jumlah_dispensasi_aktif],
    [],
    ['PENERIMAAN PER JENIS TAGIHAN'],
    ['Jenis Tagihan', 'Total (Rp)', 'Jumlah Transaksi'],
    ...d.per_jenis.map((j) => [j.jenis_tagihan, j.total, j.jumlah_transaksi]),
    [],
    ['SISWA DENGAN TUNGGAKAN TERBESAR'],
    ['Nama', 'NIS', 'Rombel', 'Jumlah Tagihan', 'Total Tunggakan (Rp)', 'Jatuh Tempo Terlama'],
    ...d.tunggakan_terbesar.map((t) => [t.nama_siswa, t.nis ?? '', t.nama_rombel ?? '', t.jumlah_tagihan, t.total_tunggakan, t.jatuh_tempo_terlama]),
  ];
}

/** CSS cetak A4 potret untuk KSR-07A: menyembunyikan chrome aplikasi, tab, dan kontrol filter. */
export const CSS_CETAK_LAPORAN_KEUANGAN = `
@media print {
  @page { size: A4 portrait; margin: 12mm; }
  .sidebar, .sidebar-backdrop, .header-jenjang, .breadcrumb, .wrapper > div:has(> nav > .breadcrumb),
  .footer, footer, .d-print-none { display: none !important; }
  .wrapper { padding-inline: 0 !important; min-height: 0 !important; }
  main { padding: 0 !important; }
  body { background: #fff !important; font-size: 9.5pt; }
  .card { border: 1px solid #ccc !important; box-shadow: none !important; break-inside: avoid; }
}
`;
