import type {
  BebasPustakaRingkasan,
  BukuDetail,
  BukuItem,
  CreateBukuRequest,
  CreateEksemplarRequest,
  CreateKategoriBukuRequest,
  CreatePeminjamanRequest,
  EksemplarBukuItem,
  EksemplarScanDetail,
  HasilKembaliPeminjaman,
  KategoriBukuItem,
  KondisiEksemplar,
  ListBukuQuery,
  ListPeminjamanQuery,
  PeminjamanItem,
  RingkasanPerpustakaan,
  Siswa,
  StatusEksemplar,
  StatusPeminjaman,
  UpdateBukuRequest,
  UpdateKategoriBukuRequest,
} from '@siakad/shared-types';
import { ambil, hapus, kirim, ubah } from '../../lib/api-client';

/**
 * Endpoint modul `perpustakaan` (Gelombang 3 · S2). Rute yayasan [Y]: tanpa `X-Jenjang`, berlaku di host `perpustakaan.` maupun
 * subdomain jenjang. Katalog dan pinjaman saya dapat dibaca semua user login; kelola dan sirkulasi hanya petugas.
 */
export const ringkasanPerpustakaan = () => ambil<RingkasanPerpustakaan>('/perpustakaan/ringkasan');

export const daftarKategoriBuku = (q?: { q?: string; page?: number; limit?: number }) =>
  ambil<KategoriBukuItem[]>('/perpustakaan/kategori', { params: { limit: 100, ...q } });
export const buatKategoriBuku = (b: CreateKategoriBukuRequest) => kirim<KategoriBukuItem>('/perpustakaan/kategori', b);
export const ubahKategoriBuku = (id: string, b: UpdateKategoriBukuRequest) => ubah<KategoriBukuItem>(`/perpustakaan/kategori/${id}`, b);
export const hapusKategoriBuku = (id: string) => hapus<null>(`/perpustakaan/kategori/${id}`);

export const daftarBuku = (q: ListBukuQuery) => ambil<BukuItem[]>('/perpustakaan/buku', { params: q });
export const detailBuku = (id: string) => ambil<BukuDetail>(`/perpustakaan/buku/${id}`);
export const buatBuku = (b: CreateBukuRequest) => kirim<BukuItem>('/perpustakaan/buku', b);
export const ubahBuku = (id: string, b: UpdateBukuRequest) => ubah<BukuItem>(`/perpustakaan/buku/${id}`, b);
export const tambahEksemplar = (idBuku: string, b: CreateEksemplarRequest) => kirim<EksemplarBukuItem>(`/perpustakaan/buku/${idBuku}/eksemplar`, b);
export const ubahEksemplar = (id: string, b: { kondisi?: KondisiEksemplar; status?: Exclude<StatusEksemplar, 'DIPINJAM'> }) =>
  ubah<EksemplarBukuItem>(`/perpustakaan/eksemplar/${id}`, b);
export const cariEksemplar = (kode: string) => ambil<EksemplarScanDetail>(`/perpustakaan/eksemplar/kode/${encodeURIComponent(kode.trim().toUpperCase())}`);

export const peminjamanSaya = (q: { status?: StatusPeminjaman; page?: number; limit?: number }) => ambil<PeminjamanItem[]>('/perpustakaan/peminjaman/saya', { params: q });
export const daftarPeminjaman = (q: ListPeminjamanQuery) => ambil<PeminjamanItem[]>('/perpustakaan/peminjaman', { params: q });
export const bebasPustaka = (idUser: string) => ambil<BebasPustakaRingkasan>(`/perpustakaan/bebas-pustaka/${idUser}`);
export const pinjamBuku = (b: CreatePeminjamanRequest) => kirim<PeminjamanItem>('/perpustakaan/pinjam', b);
export const kembalikanBuku = (id: string, b: { kondisi?: KondisiEksemplar; catatan?: string }) =>
  kirim<HasilKembaliPeminjaman>(`/perpustakaan/peminjaman/${id}/kembali`, b);

/**
 * Pencarian peminjam untuk meja sirkulasi. Backend belum punya endpoint pencarian pengguna yang terbuka bagi petugas
 * perpustakaan, jadi pencarian memakai `GET /siswa?q=` (TU dan admin unit, butuh `X-Jenjang`), sehingga hanya bekerja di
 * subdomain unit. Hasilnya memuat `id_user`, yang dipakai sebagai `id_peminjam`.
 */
export const cariPeminjam = (q: string) => ambil<Siswa[]>('/siswa', { params: { q, limit: 10 } });
