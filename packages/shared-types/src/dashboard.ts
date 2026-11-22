// Dashboard Jenjang (ADM-01, USL-030): GET /dashboard/jenjang (AJ, KS). Satu sekolah = satu dashboard; SMKTR dan SMKBM masing-masing punya sendiri.
// Semua angka dihitung di database (`fn_dashboard_jenjang`, 60_dashboard.sql). Klien hanya menampilkan, tidak menghitung ulang.

/** Dasar pengelompokan `rincian`: unit SMK per peminatan (`kelas.program_keahlian`), unit lain per tingkat. */
export type DasarRincian = 'PEMINATAN' | 'TINGKAT';

export interface DashboardKartu {
  /** `siswa.status_siswa = 'AKTIF'`, sama dengan daftar Siswa filter aktif. */
  siswa_aktif: number;
  guru_aktif: number;
  kelas_aktif: number;
  /** Rombel aktif pada semester aktif. 0 bila belum ada semester aktif. */
  rombel_aktif: number;
}

/** Buku harian kelas (absensi_harian) pada satu tanggal, siswa aktif yang berpenempatan di semester aktif. */
export interface DashboardKehadiran {
  /** YYYY-MM-DD (WIB). */
  tanggal: string;
  tercatat: number;
  hadir: number;
  sakit: number;
  izin: number;
  alpha: number;
  /** sakit + izin + alpha. */
  tidak_hadir: number;
  /** 0-100, satu desimal. Null bila belum ada yang tercatat (belum diisi, bukan 0%). */
  persen_hadir: number | null;
}

export interface DashboardPintasan {
  /** False = belum ada semester aktif: data master belum lengkap. */
  semester_aktif: boolean;
  rombel_tanpa_wali: number;
  /** Hanya KS: rapor berstatus DIAJUKAN di semester aktif. */
  rapor_menunggu?: number;
}

/** Satu baris rincian. `kunci` = kode peminatan (mis. TKR) atau tingkat (mis. 11), sesuai `dasar_rincian`. */
export interface DashboardRincian {
  kunci: string;
  siswa: number;
  rombel: number;
  tercatat: number;
  hadir: number;
  persen_hadir: number | null;
  /** Hanya KS. Null bila belum ada nilai. */
  rata_nilai?: number | null;
  /** Hanya KS. Rupiah. */
  tunggakan?: number;
}

export interface DashboardTrenHari {
  tanggal: string;
  tercatat: number;
  hadir: number;
  persen_hadir: number | null;
}

/** Hanya KS (dan SUPER_ADMIN). */
export interface DashboardEksekutif {
  rata_nilai: number | null;
  /** Rupiah, semua semester, tagihan BELUM_BAYAR dan SEBAGIAN. */
  tunggakan_total: number;
  /** 7 hari terakhir termasuk hari ini, urut tanggal naik. Tanpa grafik (GAP-24). */
  tren_kehadiran: DashboardTrenHari[];
}

export interface DashboardJenjang {
  /** Unit yang dilihat (kode jenjang, mis. SMKTR). */
  jenjang: string;
  /** Null bila belum ada semester aktif. */
  tahun_ajaran: string | null;
  semester: string | null;
  kartu: DashboardKartu;
  kehadiran: DashboardKehadiran;
  pintasan: DashboardPintasan;
  dasar_rincian: DasarRincian;
  /** Urut peminatan (abjad) atau tingkat (naik). Siswa aktif tanpa penempatan di semester aktif tidak masuk baris mana pun. */
  rincian: DashboardRincian[];
  /** Siswa aktif yang belum berpenempatan aktif di semester aktif (mis. baru diimpor tanpa kelas). */
  belum_ditempatkan: number;
  eksekutif?: DashboardEksekutif;
}
