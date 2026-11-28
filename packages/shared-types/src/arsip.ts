// Modul arsip (Bayu, F3-06 & Gelombang 1 N1 ADM-30). Kontrak: API_AND_DB_LOGIC.md §1 (baris Arsip). Nilai `kategori` belum ditetapkan, jadi teks bebas.

export const ARSIP_SORT_BY_LIST = ['created_at', 'judul', 'kategori', 'tahun', 'nomor_dokumen'] as const;
export type ArsipSortBy = (typeof ARSIP_SORT_BY_LIST)[number];
export const ARSIP_SORT_ORDER_LIST = ['asc', 'desc'] as const;
export type ArsipSortOrder = (typeof ARSIP_SORT_ORDER_LIST)[number];

/** Baris arsip. Tabel `arsip_dokumen` (`erd.md` §3.8), soft delete. Berkas disimpan lewat StorageService. */
export interface ArsipDokumen {
  id: string;
  judul: string;
  kategori: string;
  nomor_dokumen: string | null;
  deskripsi: string | null;
  tahun: string | null;
  id_storage_object: string;
  id_uploader: string;
  nama_uploader?: string | null;
  nama_berkas?: string | null;
  mime_type?: string | null;
  ukuran_berkas?: number | null;
  created_at: string;
  updated_at: string;
}

// GET /arsip?q=&kategori=&tahun=&sort_by=&sort_order=&page=&limit= (AJ, TU, KS). `q` mencari di judul dan nomor dokumen.
export interface ListArsipQuery {
  q?: string;
  kategori?: string;
  tahun?: string;
  sort_by?: ArsipSortBy;
  sort_order?: ArsipSortOrder;
  page?: number;
  limit?: number;
}

// GET /arsip/:id/berkas?unduh=true (AJ, TU, KS). Tanpa `unduh=true` dialirkan `inline` (pratinjau browser); `unduh=true` -> `attachment`.
export interface BerkasArsipQuery {
  unduh?: boolean;
}

// POST /arsip (AJ, TU): multipart/form-data. Field teks WAJIB dikirim SEBELUM `file` (PDF, JPG, atau PNG, maksimum 10 MB).
// Tiap field teks maksimum 1000 byte.
export interface CreateArsipRequest {
  judul: string;
  kategori: string;
  nomor_dokumen?: string;
  tahun?: string;
  deskripsi?: string;
}

// PATCH /arsip/:id (AJ, TU): hanya metadata. Berkas tidak dapat diganti; unggah arsip baru dan hapus yang lama.
export type UpdateArsipRequest = Partial<Omit<CreateArsipRequest, 'nomor_dokumen' | 'tahun' | 'deskripsi'>> & {
  nomor_dokumen?: string | null;
  tahun?: string | null;
  deskripsi?: string | null;
};
