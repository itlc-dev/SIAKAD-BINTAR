// Modul ppdb (Yosua, F3-05). Tabel di schema_yayasan: ppdb_periode, ppdb_pendaftar, ppdb_berkas, ppdb_seleksi.

/** Status periode. Alur: DRAFT -> DIBUKA -> DITUTUP -> SELESAI (DITUTUP boleh dibuka lagi; SELESAI final). */
export const STATUS_PERIODE_PPDB_LIST = ['DRAFT', 'DIBUKA', 'DITUTUP', 'SELESAI'] as const;
export type StatusPeriodePpdb = (typeof STATUS_PERIODE_PPDB_LIST)[number];

/**
 * Status pendaftar. DAFTAR (baru mendaftar) -> VERIFIKASI (admin mulai memeriksa berkas) -> DITERIMA | DITOLAK ->
 * DAFTAR_ULANG (sudah difinalisasi menjadi siswa). MUNDUR dipakai sekolah saat pendaftar mengundurkan diri.
 */
export const STATUS_PENDAFTARAN_LIST = ['DAFTAR', 'VERIFIKASI', 'DITERIMA', 'DITOLAK', 'DAFTAR_ULANG', 'MUNDUR'] as const;
export type StatusPendaftaran = (typeof STATUS_PENDAFTARAN_LIST)[number];

export const STATUS_VERIFIKASI_BERKAS_LIST = ['PENDING', 'VALID', 'DITOLAK'] as const;
export type StatusVerifikasiBerkas = (typeof STATUS_VERIFIKASI_BERKAS_LIST)[number];

export const HASIL_SELEKSI_LIST = ['DITERIMA', 'DITOLAK', 'CADANGAN'] as const;
export type HasilSeleksi = (typeof HASIL_SELEKSI_LIST)[number];

/** Satu persyaratan berkas pada `ppdb_periode.persyaratan` (JSONB). `jenis_berkas` huruf besar, angka, dan garis bawah. */
export interface PersyaratanPpdb {
  jenis_berkas: string;
  nama: string;
  wajib: boolean;
}

/** Periode yang tampil di halaman publik (`GET /ppdb/periode`): hanya yang sedang dibuka. */
export interface PeriodePpdbPublik {
  id: string;
  jenjang: string;
  tahun_ajaran: string;
  nama_periode: string;
  /** `YYYY-MM-DD`. */
  tgl_buka: string;
  tgl_tutup: string;
  persyaratan: PersyaratanPpdb[];
}

export interface PeriodePpdb extends Omit<PeriodePpdbPublik, 'jenjang'> {
  status: StatusPeriodePpdb;
  kuota: number;
  jumlah_pendaftar: number;
  /** DITERIMA + DAFTAR_ULANG: yang memakai kuota. */
  jumlah_diterima: number;
  created_at: string;
  updated_at: string;
}

export interface PendaftaranDibuat {
  id: string;
  no_pendaftaran: string;
  status_pendaftaran: StatusPendaftaran;
  persyaratan: PersyaratanPpdb[];
}

/** Hasil lacak publik: hanya status (kontrak), tanpa biodata. */
export interface LacakPpdb {
  status_pendaftaran: StatusPendaftaran;
}

export interface PendaftarPpdbRingkas {
  id: string;
  no_pendaftaran: string;
  nama_lengkap: string;
  asal_sekolah: string | null;
  status_pendaftaran: StatusPendaftaran;
  /** Berkas yang sudah diunggah, yang berstatus VALID, dan jumlah persyaratan periode. */
  berkas_terunggah: number;
  berkas_valid: number;
  berkas_diminta: number;
  created_at: string;
}

export interface BerkasPpdb {
  id: string;
  jenis_berkas: string;
  nama_file: string;
  mime_type: string;
  status_verifikasi: StatusVerifikasiBerkas;
  catatan_verifikasi: string | null;
  id_verifikator: string | null;
  verified_at: string | null;
}

export interface SeleksiPpdb {
  id: string;
  nilai_seleksi: number | null;
  hasil: HasilSeleksi;
  catatan: string | null;
  id_penilai: string | null;
  created_at: string;
}

export interface PendaftarPpdbDetail {
  id: string;
  id_ppdb_periode: string;
  no_pendaftaran: string;
  nama_lengkap: string;
  nisn: string | null;
  /** NIK tersamar (`1271********0001`). NIK utuh hanya lewat `GET /ppdb/pendaftar/:id/nik`. */
  nik_tersamar: string | null;
  tempat_lahir: string | null;
  tanggal_lahir: string | null;
  jenis_kelamin: string | null;
  agama: string | null;
  alamat: string | null;
  no_hp_ortu: string | null;
  nama_ayah: string | null;
  nama_ibu: string | null;
  pekerjaan_ayah: string | null;
  pekerjaan_ibu: string | null;
  asal_sekolah: string | null;
  status_pendaftaran: StatusPendaftaran;
  persyaratan: PersyaratanPpdb[];
  berkas: BerkasPpdb[];
  seleksi: SeleksiPpdb[];
  created_at: string;
  updated_at: string;
}

export interface FinalisasiPpdbHasil {
  id_siswa: string;
  id_user: string;
  nis: string;
  nisn: string;
  jumlah_orang_tua: number;
}
