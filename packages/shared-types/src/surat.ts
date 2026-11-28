/** Status surat digital sesuai CHECK constraint `ck_surat_status` di database. */
export const STATUS_SURAT_LIST = ['DRAFT', 'DIAJUKAN', 'DITANDATANGANI'] as const;
export type StatusSurat = (typeof STATUS_SURAT_LIST)[number];

/** Jenis surat resmi sekolah (GAP-07; kolom `jenis_surat` VarChar(30)). */
export const JENIS_SURAT_LIST = ['KETERANGAN_AKTIF', 'MUTASI', 'BERKELAKUAN_BAIK', 'UNDANGAN', 'LAINNYA'] as const;
export type JenisSurat = (typeof JENIS_SURAT_LIST)[number];

/** Status kesiapan berkas PDF surat bertanda tangan QR (GAP-19). */
export const STATUS_PDF_SURAT_LIST = ['BELUM_SIAP', 'DIPROSES', 'SIAP'] as const;
export type StatusPdfSurat = (typeof STATUS_PDF_SURAT_LIST)[number];

/**
 * Daftar placeholder yang diisi otomatis oleh server saat menyusun surat (`ADM-27`, `ADM-28`).
 * Frontend dapat menampilkannya sebagai daftar variabel bawaan / field baca-saja pada form `data_isian`.
 */
export const PLACEHOLDER_OTOMATIS_SURAT = [
  'no_surat',
  'tanggal_surat',
  'nama_sekolah',
  'jenjang',
  'alamat_sekolah',
  'tahun_ajaran',
  'semester',
  'nama_siswa',
  'nis',
  'nisn',
  'tempat_lahir',
  'tanggal_lahir',
  'jenis_kelamin',
  'agama',
  'alamat_siswa',
  'kelas',
  'rombel',
  'jenis_mutasi',
  'tanggal_mutasi',
  'sekolah_asal_tujuan',
  'alasan_mutasi',
] as const;
export type PlaceholderOtomatisSurat = (typeof PLACEHOLDER_OTOMATIS_SURAT)[number];

/** Satu template HTML surat (`GET /surat/template`, `POST /surat/template`, `PATCH /surat/template/:id`). */
export interface TemplateSuratItem {
  id: string;
  kode_template: string;
  nama_template: string;
  jenis_surat: JenisSurat;
  template_html: string;
  placeholder_fields: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Ringkasan satu surat digital (`GET /surat`, `GET /surat/saya`). */
export interface SuratDigitalItem {
  id: string;
  id_template: string;
  kode_template: string;
  nama_template: string;
  no_surat: string | null;
  id_siswa: string | null;
  nama_siswa: string | null;
  nis: string | null;
  nisn: string | null;
  jenis_surat: JenisSurat;
  status_surat: StatusSurat;
  id_penanda_tangan: string | null;
  nama_penanda_tangan: string | null;
  is_locked: boolean;
  signed_at: string | null;
  status_pdf: StatusPdfSurat;
  id_storage_object_pdf: string | null;
  created_at: string;
  updated_at: string;
}

/** Detail surat digital beserta isi terender dan metadata tanda tangan (`GET /surat/:id`). */
export interface SuratDigitalDetail extends SuratDigitalItem {
  data_isian: Record<string, string>;
  konten_final: string | null;
  barcode_ttd: string | null;
  sha256_hash: string | null;
}

export interface ListTemplateSuratQuery {
  q?: string;
  jenis_surat?: JenisSurat;
  is_active?: boolean;
  page?: number;
  limit?: number;
}

export interface CreateTemplateSuratRequest {
  kode_template: string;
  nama_template: string;
  jenis_surat: JenisSurat;
  template_html: string;
  placeholder_fields?: string[];
  is_active?: boolean;
}

export interface UpdateTemplateSuratRequest {
  nama_template?: string;
  jenis_surat?: JenisSurat;
  template_html?: string;
  placeholder_fields?: string[];
  is_active?: boolean;
}

export interface ListSuratQuery {
  q?: string;
  status?: StatusSurat;
  jenis_surat?: JenisSurat;
  id_siswa?: string;
  page?: number;
  limit?: number;
}

export interface ListSuratSayaQuery {
  id_siswa?: string;
  page?: number;
  limit?: number;
}

export interface CreateSuratRequest {
  id_template: string;
  id_siswa?: string;
  data_isian?: Record<string, string>;
}

export interface UpdateSuratRequest {
  id_template?: string;
  id_siswa?: string | null;
  data_isian?: Record<string, string>;
}
