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

// ─── Dasbor Guru dan Siswa (F5-20 / R14) ───────────────────────────────────────────────────────

export interface DashboardJadwalItem {
  id_jadwal: string;
  jam_ke: number;
  /** `HH:mm`. */
  jam_mulai: string;
  /** `HH:mm`. */
  jam_selesai: string;
  nama_mapel: string;
  kode_mapel: string;
  nama_rombel: string;
  nama_guru: string;
  nama_ruangan: string | null;
}

export interface DashboardGuruPengampu {
  id_pengampu: string;
  id_rombel: string;
  nama_rombel: string;
  nama_mapel: string;
  kode_mapel: string;
  jumlah_siswa: number;
  nilai_sumatif_terisi: number;
  rapor_selesai: number;
}

export interface DashboardGuruRombelWali {
  id_rombel: string;
  nama_rombel: string;
  jumlah_siswa: number;
  absensi_hari_ini_tercatat: number;
  konflik_absensi_hari_ini: number;
  rapor_draft: number;
  rapor_diajukan: number;
  rapor_disetujui: number;
}

export interface DashboardGuru {
  jenjang: string;
  /** `YYYY-MM-DD` (WIB). */
  tanggal: string;
  /** 1 = Senin .. 7 = Minggu. */
  hari: number;
  tahun_ajaran: string | null;
  semester: string | null;
  id_guru: string;
  nama_guru: string;
  ringkasan: {
    total_pengampu: number;
    total_rombel_diampu: number;
    total_siswa_diampu: number;
    jadwal_hari_ini: number;
    total_rombel_wali: number;
  };
  jadwal_hari_ini: DashboardJadwalItem[];
  pengampu: DashboardGuruPengampu[];
  rombel_wali: DashboardGuruRombelWali[];
}

export interface DashboardSiswaPresensi {
  bulan: number;
  tahun: number;
  hadir: number;
  sakit: number;
  izin: number;
  alpha: number;
  total_tercatat: number;
  persen_hadir: number | null;
}

export interface DashboardSiswaRapor {
  id_semester: string;
  nama_semester: string;
  kode_tahun_ajaran: string;
  status_rapor: string | null;
  total_mapel: number;
  mapel_ternilai: number;
  /** Diisi hanya bila status_rapor === 'DISETUJUI' dan SPP semester ini lunas; selain itu `null`. */
  rata_rata_nilai: number | null;
  /** `false` bila status_rapor === 'DISETUJUI' namun tagihan SPP semester ini belum lunas. */
  spp_lunas?: boolean;
}

export interface DashboardSiswaTagihan {
  jumlah_belum_lunas: number;
  /** String nominal rupiah eksak (bukan number float). */
  total_tunggakan: string;
  /** `YYYY-MM-DD` atau null bila tidak ada tagihan aktif. */
  jatuh_tempo_terdekat: string | null;
}

export interface DashboardSiswaKartu {
  ada_periode_aktif: boolean;
  jenis_ujian: string | null;
  status_akses: string | null;
  batas_waktu_sementara: string | null;
}

export interface DashboardSiswa {
  jenjang: string;
  /** `YYYY-MM-DD` (WIB). */
  tanggal: string;
  /** 1 = Senin .. 7 = Minggu. */
  hari: number;
  tahun_ajaran: string | null;
  semester: string | null;
  siswa: {
    id: string;
    nis: string;
    nisn: string | null;
    nama_lengkap: string;
    nama_rombel: string | null;
    nama_kelas: string | null;
    nama_wali_kelas: string | null;
  };
  jadwal_hari_ini: DashboardJadwalItem[];
  presensi_bulan_ini: DashboardSiswaPresensi;
  rapor_semester_ini: DashboardSiswaRapor | null;
  tagihan: DashboardSiswaTagihan;
  kartu_ujian: DashboardSiswaKartu;
}

export type DashboardRingkas =
  | { tipe: 'JENJANG'; data: DashboardJenjang }
  | { tipe: 'GURU'; data: DashboardGuru }
  | { tipe: 'SISWA'; data: DashboardSiswa };
