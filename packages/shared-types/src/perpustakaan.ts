// Kontrak modul Perpustakaan Yayasan (S2 / F3-04; layar ADM-31, ADM-32, SO-07, portal perpustakaan.).
import type { Jenjang, Role } from './tenant';

/** Kondisi fisik eksemplar buku (GAP-07; kolom `kondisi` VarChar(15)). */
export const KONDISI_EKSEMPLAR_LIST = ['BAIK', 'RUSAK_RINGAN', 'RUSAK_BERAT', 'HILANG'] as const;
export type KondisiEksemplar = (typeof KONDISI_EKSEMPLAR_LIST)[number];

/** Status ketersediaan eksemplar buku (GAP-07; kolom `status` VarChar(15)). */
export const STATUS_EKSEMPLAR_LIST = ['TERSEDIA', 'DIPINJAM', 'HILANG', 'RUSAK'] as const;
export type StatusEksemplar = (typeof STATUS_EKSEMPLAR_LIST)[number];

/** Status transaksi peminjaman buku (GAP-07; kolom `status_peminjaman` VarChar(15)). */
export const STATUS_PEMINJAMAN_LIST = ['DIPINJAM', 'DIKEMBALIKAN', 'TERLAMBAT', 'HILANG'] as const;
export type StatusPeminjaman = (typeof STATUS_PEMINJAMAN_LIST)[number];

/** Tarif denda keterlambatan bawaan per hari dalam Rupiah (GAP-25; dapat diubah lewat env `PERPUSTAKAAN_DENDA_PER_HARI`). */
export const TARIF_DENDA_HARIAN_BAWAAN = 1000;

/** Lama peminjaman bawaan dalam hari kalender (GAP-25; dapat diubah lewat env `PERPUSTAKAAN_LAMA_PINJAM_HARI`). */
export const LAMA_PINJAM_HARI_BAWAAN = 7;

export interface KategoriBukuItem {
  id: string;
  kode_kategori: string;
  nama_kategori: string;
  jumlah_buku: number;
  created_at: string;
}

export interface BukuItem {
  id: string;
  id_kategori: string;
  kode_kategori: string;
  nama_kategori: string;
  isbn: string | null;
  judul: string;
  pengarang: string | null;
  penerbit: string | null;
  tahun_terbit: number | null;
  jumlah_eksemplar: number;
  jumlah_tersedia: number;
  lokasi_rak: string | null;
  foto_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface EksemplarBukuItem {
  id: string;
  id_buku: string;
  kode_eksemplar: string;
  kondisi: KondisiEksemplar;
  status: StatusEksemplar;
  created_at: string;
  updated_at: string;
}

export interface BukuDetail extends BukuItem {
  eksemplar: EksemplarBukuItem[];
}

export interface PeminjamanItem {
  id: string;
  id_peminjam: string;
  nama_peminjam: string;
  username_peminjam: string;
  kode_jenjang: Jenjang | null;
  id_eksemplar: string;
  kode_eksemplar: string;
  id_buku: string;
  judul_buku: string;
  id_petugas_pinjam: string | null;
  nama_petugas_pinjam: string | null;
  id_petugas_kembali: string | null;
  nama_petugas_kembali: string | null;
  /** `YYYY-MM-DD`. */
  tgl_pinjam: string;
  /** `YYYY-MM-DD`. */
  tgl_wajib_kembali: string;
  /** `YYYY-MM-DD` atau `null` bila belum dikembalikan. */
  tgl_kembali: string | null;
  status_peminjaman: StatusPeminjaman;
  terlambat: boolean;
  hari_terlambat: number;
  denda: number;
  estimasi_denda: number;
  catatan: string | null;
  created_at: string;
  updated_at: string;
}

/** Hasil pemindaian barcode `kode_eksemplar` pada meja sirkulasi (`ADM-32`). */
export interface EksemplarScanDetail extends EksemplarBukuItem {
  judul_buku: string;
  pengarang: string | null;
  lokasi_rak: string | null;
  peminjaman_aktif: PeminjamanItem | null;
}

/** Hasil pengembalian buku beserta rincian keterlambatan & tarif denda. */
export interface HasilKembaliPeminjaman extends PeminjamanItem {
  tarif_denda_harian: number;
}

/** Ringkasan bebas pustaka per pengguna/siswa (`GET /perpustakaan/bebas-pustaka/:id_user`). */
export interface BebasPustakaRingkasan {
  id_user: string;
  nama_lengkap: string;
  bebas_pustaka: boolean;
  pinjaman_aktif: number;
  pinjaman_terlambat: number;
  total_estimasi_denda: number;
}

/** Kandidat peminjam lintas jenjang (`GET /perpustakaan/peminjam`) untuk meja sirkulasi (`ADM-32` / `perpustakaan.`). */
export interface PeminjamPerpustakaanItem {
  id_user: string;
  username: string;
  nama_lengkap: string;
  /** Jenjang utama pengguna (`null` untuk akun global seperti PUSTAKAWAN/SUPER_ADMIN). */
  kode_jenjang: Jenjang | null;
  /** Daftar seluruh jenjang akses pengguna (mendukung guru/staf lintas unit). */
  jenjang_akses: Jenjang[];
  /** Daftar role aktif unik milik pengguna. */
  roles: Role[];
  /** Jumlah pinjaman aktif saat ini (belum dikembalikan). */
  pinjaman_aktif: number;
}

export interface ListPeminjamQuery {
  q?: string;
  jenjang?: Jenjang;
  limit?: number;
}

/** Ringkasan statistik dasbor Perpustakaan Yayasan (`GET /perpustakaan/ringkasan`). */
export interface RingkasanPerpustakaan {
  total_kategori: number;
  total_judul: number;
  total_eksemplar: number;
  total_tersedia: number;
  sedang_dipinjam: number;
  terlambat: number;
  tarif_denda_harian: number;
  lama_pinjam_hari: number;
}

export interface ListKategoriBukuQuery {
  q?: string;
  page?: number;
  limit?: number;
}

export interface CreateKategoriBukuRequest {
  kode_kategori: string;
  nama_kategori: string;
}

export interface UpdateKategoriBukuRequest {
  kode_kategori?: string;
  nama_kategori?: string;
}

export interface ListBukuQuery {
  q?: string;
  id_kategori?: string;
  tersedia?: boolean;
  page?: number;
  limit?: number;
}

export interface CreateBukuRequest {
  id_kategori: string;
  judul: string;
  isbn?: string;
  pengarang?: string;
  penerbit?: string;
  tahun_terbit?: number;
  lokasi_rak?: string;
}

export interface UpdateBukuRequest {
  id_kategori?: string;
  judul?: string;
  isbn?: string | null;
  pengarang?: string | null;
  penerbit?: string | null;
  tahun_terbit?: number | null;
  lokasi_rak?: string | null;
}

export interface CreateEksemplarRequest {
  kode_eksemplar: string;
  kondisi?: KondisiEksemplar;
}

export interface UpdateEksemplarRequest {
  kondisi?: KondisiEksemplar;
  status?: Exclude<StatusEksemplar, 'DIPINJAM'>;
}

export interface ListPeminjamanQuery {
  status?: StatusPeminjaman;
  jenjang?: Jenjang;
  id_peminjam?: string;
  terlambat?: boolean;
  q?: string;
  page?: number;
  limit?: number;
}

export interface CreatePeminjamanRequest {
  id_peminjam: string;
  id_eksemplar?: string;
  kode_eksemplar?: string;
  kode_jenjang?: Jenjang;
  /** `YYYY-MM-DD`; bila kosong otomatis hari ini + lama pinjam bawaan. */
  tgl_wajib_kembali?: string;
  catatan?: string;
}

export interface KembalikanPeminjamanRequest {
  kondisi?: KondisiEksemplar;
  catatan?: string;
}

export interface ImportBukuBarisRequest {
  kode_kategori: string;
  nama_kategori?: string;
  judul: string;
  isbn?: string;
  pengarang?: string;
  penerbit?: string;
  tahun_terbit?: number;
  lokasi_rak?: string;
  kode_eksemplar?: string[];
}

export interface ImportBukuRequest {
  items: ImportBukuBarisRequest[];
}

export interface HasilImportBuku {
  berhasil: number;
  eksemplar_dibuat: number;
  gagal: Array<{ baris: number; pesan: string }>;
}
