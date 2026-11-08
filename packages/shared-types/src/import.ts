// Modul import (Bayu): /import/batch (F2-07). Alur ETL: unggah CSV → staging → validasi → pratinjau → terapkan (MERGE).
// Tabel `import_batch` dan `import_baris` per jenjang (`erd.md` §8.4 D32). Rancangan: spesifikasi-msbd/11 §5.

/** Jenis impor yang sudah didukung. GURU, nilai, dan rapor historis menyusul dengan fungsi SQL per jenis (70_import.sql). */
export const JENIS_IMPOR_LIST = ['SISWA'] as const;
export type JenisImpor = (typeof JENIS_IMPOR_LIST)[number];

export const STATUS_IMPOR_LIST = ['DIUNGGAH', 'DIVALIDASI', 'DITERAPKAN', 'GAGAL'] as const;
export type StatusImpor = (typeof STATUS_IMPOR_LIST)[number];

/** Header template baku untuk jenis SISWA (huruf kecil, spasi dan strip menjadi garis bawah). `nis` wajib hanya untuk siswa baru. */
export const KOLOM_IMPOR_SISWA = [
  'nisn', 'nis', 'nama_lengkap', 'nama_panggilan', 'jenis_kelamin', 'tempat_lahir', 'tanggal_lahir', 'agama', 'tahun_masuk',
] as const;
export const KOLOM_WAJIB_IMPOR_SISWA = ['nisn', 'nama_lengkap', 'jenis_kelamin', 'tanggal_lahir'] as const;

/** Ringkasan satu batch. */
export interface ImportBatch {
  id: string;
  jenis: JenisImpor;
  nama_berkas: string;
  status: StatusImpor;
  total_baris: number;
  baris_gagal: number;
  /** total_baris - baris_gagal: yang akan masuk saat diterapkan. */
  baris_valid: number;
  id_pengunggah: string;
  created_at: string;
  updated_at: string;
}

/**
 * POST /import/batch?jenis=SISWA&nama_berkas=siswa.csv (AJ, TU). **Badan = CSV mentah** dengan `Content-Type: text/csv`
 * (bukan multipart), di-stream dan tidak disimpan di disk. Pemisah `,` `;` atau tab dikenali dari baris header.
 * Tanpa `nama_berkas`, dipakai "tanpa-nama.csv". Validasi langsung dijalankan: status hasilnya DIVALIDASI.
 */
export interface UnggahImporQuery {
  jenis: JenisImpor;
  nama_berkas?: string;
}

/** Hasil POST /import/batch. `kolom_diabaikan` = header di berkas yang bukan bagian template. */
export interface UnggahImporResult {
  batch: ImportBatch;
  kolom_diabaikan: string[];
}

/** Satu baris gagal di pratinjau (GET /import/batch/:id). */
export interface ImportBarisGagal {
  no_baris: number;
  data: Record<string, string>;
  galat: string[];
}

// GET /import/batch/:id?page=&limit= (AJ, TU; TU hanya batch miliknya). Daftar baris gagal berpaginasi (meta ada di envelope).
export interface DetailImpor {
  batch: ImportBatch;
  baris_gagal: ImportBarisGagal[];
}

/** Hasil POST /import/batch/:id/terapkan (AJ). `ditambah` = siswa baru (akun SISWA dibuat tanpa kata sandi), `dilewati` = baris bergalat. */
export interface TerapkanImporResult {
  batch: ImportBatch;
  ditambah: number;
  diperbarui: number;
  dilewati: number;
}
