// Modul inventaris (Bayu). /inventaris/ruangan (F2-02); /inventaris/kategori, /inventaris/aset, pemeliharaan (F3-06).
// Kontrak: API_AND_DB_LOGIC.md §1 (baris Inventaris). Nilai `kondisi`, `status`, dan `sumber_dana` belum ditetapkan (GAP-07),
// jadi diperlakukan sebagai teks bebas.

/** Kondisi ruangan (BUG-089): hanya dua nilai; rincian kerusakan ditulis di `keterangan_kondisi`. */
export const KONDISI_RUANGAN_LIST = ['BAIK', 'TIDAK BAIK'] as const;
export type KondisiRuangan = (typeof KONDISI_RUANGAN_LIST)[number];

/** Jenis ruangan baku di form; selain ini isian teks bebas (maks 30 karakter) lewat pilihan "Lainnya" (BUG-089). */
export const JENIS_RUANGAN_BAKU = ['Kelas', 'Lab', 'Aula'] as const;
export const JENIS_RUANGAN_MAKS = 30;
export const KETERANGAN_KONDISI_MAKS = 200;

/** Baris ruangan. Tabel `ruangan` per jenjang (`erd.md` §3.12), tanpa `deleted_at`. */
export interface Ruangan {
  id: string;
  kode_ruangan: string;
  nama_ruangan: string;
  jenis_ruangan: string | null;
  kapasitas: number | null;
  lantai: string | null;
  kondisi: KondisiRuangan | null;
  keterangan_kondisi: string | null;
  created_at: string;
  updated_at: string;
}

// GET /inventaris/ruangan?q=&jenis_ruangan=&page=&limit= (TU, AJ). `q` mencari di kode dan nama (tanpa beda huruf besar).
export interface ListRuanganQuery {
  q?: string;
  jenis_ruangan?: string;
  page?: number;
  limit?: number;
}

// POST /inventaris/ruangan (TU, AJ). `kode_ruangan` unik per jenjang: kode ganda dijawab 409.
export interface CreateRuanganRequest {
  kode_ruangan: string;
  nama_ruangan: string;
  jenis_ruangan?: string;
  kapasitas?: number;
  lantai?: string;
  kondisi?: KondisiRuangan;
  keterangan_kondisi?: string;
}

// PATCH /inventaris/ruangan/:id (TU, AJ). Semua kolom opsional; `null` mengosongkan kolom yang boleh kosong. DELETE: 409 bila masih dipakai
// kelas, rombel, aset, jadwal pelajaran, atau ruang ujian.
export type UpdateRuanganRequest = Partial<Omit<CreateRuanganRequest, 'jenis_ruangan' | 'kapasitas' | 'lantai' | 'kondisi' | 'keterangan_kondisi'>> & {
  jenis_ruangan?: string | null;
  kapasitas?: number | null;
  lantai?: string | null;
  kondisi?: KondisiRuangan | null;
  keterangan_kondisi?: string | null;
};

/** Baris kategori aset. Tabel `kategori_aset` (`erd.md` §3.10), tanpa `deleted_at`. */
export interface KategoriAset {
  id: string;
  kode_kategori: string;
  nama_kategori: string;
  created_at: string;
}

// GET /inventaris/kategori?q=&page=&limit= (TU, AJ). `q` mencari di kode dan nama.
export interface ListKategoriAsetQuery {
  q?: string;
  page?: number;
  limit?: number;
}

// POST /inventaris/kategori (TU, AJ). `kode_kategori` unik per jenjang: kode ganda dijawab 409.
export interface CreateKategoriAsetRequest {
  kode_kategori: string;
  nama_kategori: string;
}

// PATCH /inventaris/kategori/:id (TU, AJ). DELETE: 409 bila masih dipakai aset (termasuk aset yang sudah dihapus lunak).
export type UpdateKategoriAsetRequest = Partial<CreateKategoriAsetRequest>;

/** Ringkasan kategori dan ruangan yang ikut di baris aset, supaya daftar aset tidak perlu query kedua. */
export interface AsetKategoriRingkas {
  id: string;
  kode_kategori: string;
  nama_kategori: string;
}
export interface AsetRuanganRingkas {
  id: string;
  kode_ruangan: string;
  nama_ruangan: string;
}

/** Baris aset. Tabel `inventaris_aset` (`erd.md` §3.10), soft delete. `harga_perolehan` dalam rupiah (numeric 15,2). */
export interface Aset {
  id: string;
  kode_aset: string;
  nama_aset: string;
  id_kategori: string;
  kategori: AsetKategoriRingkas;
  id_ruangan: string | null;
  ruangan: AsetRuanganRingkas | null;
  merk: string | null;
  tahun_perolehan: number | null;
  harga_perolehan: number | null;
  sumber_dana: string | null;
  kondisi: string;
  status: string;
  catatan: string | null;
  created_at: string;
  updated_at: string;
}

// GET /inventaris/aset?q=&id_kategori=&id_ruangan=&kondisi=&status=&page=&limit= dan GET /inventaris/aset/:id (TU, AJ, KS). `q` mencari di kode dan nama.
export interface ListAsetQuery {
  q?: string;
  id_kategori?: string;
  id_ruangan?: string;
  kondisi?: string;
  status?: string;
  page?: number;
  limit?: number;
}

// POST /inventaris/aset (TU, AJ). `kode_aset` unik di antara aset yang belum dihapus: kode ganda dijawab 409.
// `kondisi` bawaan BAIK dan `status` bawaan AKTIF. Foto aset belum termasuk (alur unggah GAP-10).
export interface CreateAsetRequest {
  kode_aset: string;
  nama_aset: string;
  id_kategori: string;
  id_ruangan?: string;
  merk?: string;
  tahun_perolehan?: number;
  harga_perolehan?: number;
  sumber_dana?: string;
  kondisi?: string;
  status?: string;
  catatan?: string;
}

// PATCH /inventaris/aset/:id (TU, AJ). Semua field opsional; `id_ruangan: null` melepas aset dari ruangan.
export type UpdateAsetRequest = Partial<Omit<CreateAsetRequest, 'id_ruangan' | 'merk' | 'sumber_dana' | 'catatan' | 'tahun_perolehan' | 'harga_perolehan'>> & {
  id_ruangan?: string | null;
  merk?: string | null;
  tahun_perolehan?: number | null;
  harga_perolehan?: number | null;
  sumber_dana?: string | null;
  catatan?: string | null;
};

/** Ringkasan staf penanggung jawab pada baris pemeliharaan agar detail aset tidak perlu query kedua. */
export interface PemeliharaanPenanggungJawabRingkas {
  id: string;
  nama_lengkap: string;
}

/** Baris riwayat pemeliharaan. Tabel `pemeliharaan_aset`. `tanggal` berformat YYYY-MM-DD. */
export interface PemeliharaanAset {
  id: string;
  id_aset: string;
  id_penanggung_jawab: string | null;
  penanggung_jawab: PemeliharaanPenanggungJawabRingkas | null;
  tanggal: string;
  jenis_pemeliharaan: string;
  deskripsi: string | null;
  biaya: number | null;
  created_at: string;
}

// GET /inventaris/aset/:id/pemeliharaan?page=&limit= (TU, AJ). Terbaru dulu.
export interface ListPemeliharaanQuery {
  page?: number;
  limit?: number;
}

// POST /inventaris/aset/:id/pemeliharaan (TU, AJ). `id_penanggung_jawab` harus id staf di jenjang aktif.
export interface CreatePemeliharaanRequest {
  tanggal: string;
  jenis_pemeliharaan: string;
  deskripsi?: string;
  biaya?: number;
  id_penanggung_jawab?: string;
}
