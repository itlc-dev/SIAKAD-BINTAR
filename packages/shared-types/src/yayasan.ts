import type { Jenjang } from './tenant';

/**
 * Kontrak Portal Yayasan:
 * - YAY-01: `GET /dashboard/yayasan` (SUPER_ADMIN, lintas 6 jenjang, cache 5 menit).
 * - YAY-05: `GET /keuangan/laporan/yayasan` (SUPER_ADMIN, rekap pendapatan, tunggakan, dan tren bulanan lintas jenjang).
 *
 * Angka uang dikirim sebagai string desimal eksak dari server (PLAN §7.2, YAY-05 Aturan).
 */

export interface DashboardYayasanRingkasan {
  total_siswa_aktif: number;
  total_guru: number;
  total_staf: number;
  /** Total pembayaran bulan berjalan (WIB) lintas 6 jenjang, dalam string rupiah eksak. */
  pendapatan_bulan_ini: string;
  /** Total sisa tagihan BELUM_BAYAR dan SEBAGIAN lintas 6 jenjang, dalam string rupiah eksak. */
  total_tunggakan: string;
  /** Rata-rata kehadiran bulan berjalan (0-100, satu desimal). Null bila belum ada catatan absensi. */
  rata_kehadiran_persen: number | null;
}

export interface DashboardYayasanPerJenjang {
  jenjang: Jenjang;
  nama_jenjang: string;
  siswa_aktif: number;
  guru_aktif: number;
  staf_aktif: number;
  pendapatan_bulan_ini: string;
  total_tunggakan: string;
  /** Persentase hadir bulan berjalan (0-100, satu desimal). Null bila belum ada catatan absensi. */
  kehadiran_persen: number | null;
}

export interface DashboardYayasanPpdbPerJenjang {
  jenjang: Jenjang;
  nama_jenjang: string;
  total_pendaftar: number;
  diterima: number;
  ditolak: number;
}

export interface DashboardYayasanPpdb {
  total_pendaftar: number;
  diterima: number;
  ditolak: number;
  per_jenjang: DashboardYayasanPpdbPerJenjang[];
}

export interface DashboardYayasanSistem {
  total_user_aktif: number;
  audit_log_24_jam: number;
}

export interface DashboardYayasanResponse {
  /** ISO-8601 timestamp saat agregat dihitung (ditampilkan sebagai "Diperbarui pukul HH.mm WIB"). */
  diperbarui_pada: string;
  ringkasan: DashboardYayasanRingkasan;
  /** Selalu satu baris per unit, urut JENJANG_LIST (SD, SMP, MTS, SMA, SMKTR, SMKBM, DEMO). */
  per_jenjang: DashboardYayasanPerJenjang[];
  ppdb: DashboardYayasanPpdb;
  ringkasan_sistem: DashboardYayasanSistem;
}

// ── YAY-05: Laporan Keuangan Yayasan ─────────────────────────────────────────

export interface LaporanKeuanganYayasanQuery {
  /** Tahun kalender (bawaan: tahun berjalan WIB). */
  tahun?: number;
  /** Tanggal mulai inklusif `YYYY-MM-DD` (WIB). */
  dari?: string;
  /** Tanggal akhir inklusif `YYYY-MM-DD` (WIB). */
  sampai?: string;
}

export interface LaporanKeuanganYayasanRingkasan {
  total_pendapatan: string;
  total_tunggakan: string;
  total_siswa_menunggak: number;
  jumlah_transaksi: number;
}

export interface LaporanKeuanganYayasanPerJenjang {
  jenjang: Jenjang;
  nama_jenjang: string;
  pendapatan: string;
  tunggakan: string;
  siswa_menunggak: number;
  jumlah_transaksi: number;
}

export interface LaporanKeuanganYayasanTrenBulanan {
  /** Format `YYYY-MM`. */
  bulan: string;
  total: string;
  per_jenjang: Record<Jenjang, string>;
}

export interface LaporanKeuanganYayasanResponse {
  tahun: number;
  /** `YYYY-MM-DD` */
  dari: string;
  /** `YYYY-MM-DD` */
  sampai: string;
  /** ISO-8601 timestamp. */
  diperbarui_pada: string;
  ringkasan: LaporanKeuanganYayasanRingkasan;
  /** Selalu satu baris per unit, urut JENJANG_LIST (SD, SMP, MTS, SMA, SMKTR, SMKBM, DEMO). */
  per_jenjang: LaporanKeuanganYayasanPerJenjang[];
  /** Seluruh bulan dari `dari` s.d. `sampai`, urut menaik. */
  tren_bulanan: LaporanKeuanganYayasanTrenBulanan[];
}
