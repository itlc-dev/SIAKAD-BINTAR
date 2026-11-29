import type {
  ApiFieldError,
  CreateBukuRequest,
  CreateKategoriBukuRequest,
  CreatePeminjamanRequest,
  KondisiEksemplar,
  PeminjamanItem,
  Role,
  StatusEksemplar,
  StatusPeminjaman,
  UpdateBukuRequest,
} from '@siakad/shared-types';
import { KONDISI_EKSEMPLAR_LIST, STATUS_PEMINJAMAN_LIST } from '@siakad/shared-types';

// Pembantu murni Perpustakaan Yayasan (Gelombang 3 · S2). Batas dan pola mengikuti `perpustakaan.dto.ts`; server penentu.

const POLA_KODE_KATEGORI = /^[A-Z0-9._-]{2,20}$/;
const POLA_KODE_EKSEMPLAR = /^[A-Z0-9._/-]{2,50}$/;
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

export const LABEL_KONDISI: Record<KondisiEksemplar, string> = {
  BAIK: 'Baik',
  RUSAK_RINGAN: 'Rusak ringan',
  RUSAK_BERAT: 'Rusak berat',
  HILANG: 'Hilang',
};

export const LABEL_STATUS_EKSEMPLAR: Record<StatusEksemplar, string> = {
  TERSEDIA: 'Tersedia',
  DIPINJAM: 'Dipinjam',
  HILANG: 'Hilang',
  RUSAK: 'Rusak',
};

export const WARNA_STATUS_EKSEMPLAR: Record<StatusEksemplar, string> = {
  TERSEDIA: 'success',
  DIPINJAM: 'warning',
  HILANG: 'danger',
  RUSAK: 'secondary',
};

export const LABEL_STATUS_PINJAM: Record<StatusPeminjaman, string> = {
  DIPINJAM: 'Dipinjam',
  DIKEMBALIKAN: 'Dikembalikan',
  TERLAMBAT: 'Terlambat',
  HILANG: 'Hilang',
};

export const WARNA_STATUS_PINJAM: Record<StatusPeminjaman, string> = {
  DIPINJAM: 'primary',
  DIKEMBALIKAN: 'success',
  TERLAMBAT: 'danger',
  HILANG: 'dark',
};

export const PILIHAN_KONDISI = KONDISI_EKSEMPLAR_LIST.map((v) => ({ value: v, label: LABEL_KONDISI[v] }));
export const PILIHAN_STATUS_PINJAM = STATUS_PEMINJAMAN_LIST.map((v) => ({ value: v, label: LABEL_STATUS_PINJAM[v] }));

/** Petugas perpustakaan: kelola koleksi, sirkulasi (`@Roles` POST/PATCH di backend). SUPER_ADMIN selalu lolos di server. */
export const PERAN_PETUGAS: readonly Role[] = ['PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG'];
export const adalahPetugasPustaka = (roles: Role[]): boolean => roles.some((r) => r === 'SUPER_ADMIN' || PERAN_PETUGAS.includes(r));

/** Hari ini `YYYY-MM-DD` ditambah `hari`, dihitung dengan UTC dari tanggal lokal agar tidak bergeser zona waktu. */
export function tambahHari(tanggal: string, hari: number): string {
  const [y, m, d] = tanggal.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + hari));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** Keterangan jatuh tempo: "terlambat 3 hari", "jatuh tempo hari ini", atau "sisa 2 hari". Pinjaman selesai: kosong. */
export function keteranganJatuhTempo(p: Pick<PeminjamanItem, 'tgl_wajib_kembali' | 'tgl_kembali' | 'hari_terlambat' | 'status_peminjaman'>, hari: string): string {
  if (p.tgl_kembali || p.status_peminjaman === 'DIKEMBALIKAN' || p.status_peminjaman === 'HILANG') return '';
  if (p.hari_terlambat > 0) return `terlambat ${p.hari_terlambat} hari`;
  if (p.tgl_wajib_kembali === hari) return 'jatuh tempo hari ini';
  const [y1, m1, d1] = hari.split('-').map(Number) as [number, number, number];
  const [y2, m2, d2] = p.tgl_wajib_kembali.split('-').map(Number) as [number, number, number];
  const sisa = Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
  return sisa > 0 ? `sisa ${sisa} hari` : '';
}

/** Persentase buku tersedia, untuk bilah ketersediaan; 0 bila tidak ada eksemplar. */
export const persenTersedia = (b: { jumlah_eksemplar: number; jumlah_tersedia: number }): number =>
  b.jumlah_eksemplar <= 0 ? 0 : Math.round((b.jumlah_tersedia / b.jumlah_eksemplar) * 100);

// ───────────────────────────── Kategori ─────────────────────────────

export interface FormKategoriNilai {
  kode_kategori: string;
  nama_kategori: string;
}

export function validasiKategori(n: FormKategoriNilai): ApiFieldError[] {
  const g: ApiFieldError[] = [];
  if (!POLA_KODE_KATEGORI.test(n.kode_kategori.trim().toUpperCase())) {
    g.push({ field: 'kode_kategori', message: 'Kode 2-20 karakter: huruf kapital, angka, titik, garis bawah, atau strip' });
  }
  const nama = n.nama_kategori.trim();
  if (nama.length < 2 || nama.length > 100) g.push({ field: 'nama_kategori', message: 'Nama kategori 2-100 karakter' });
  return g;
}

export const keBodyKategori = (n: FormKategoriNilai): CreateKategoriBukuRequest => ({
  kode_kategori: n.kode_kategori.trim().toUpperCase(),
  nama_kategori: n.nama_kategori.trim(),
});

// ───────────────────────────── Buku ─────────────────────────────

export interface FormBukuNilai {
  id_kategori: string;
  judul: string;
  isbn: string;
  pengarang: string;
  penerbit: string;
  tahun_terbit: string;
  lokasi_rak: string;
}

export const FORM_BUKU_AWAL: FormBukuNilai = { id_kategori: '', judul: '', isbn: '', pengarang: '', penerbit: '', tahun_terbit: '', lokasi_rak: '' };

export function validasiBuku(n: FormBukuNilai): ApiFieldError[] {
  const g: ApiFieldError[] = [];
  if (!n.id_kategori) g.push({ field: 'id_kategori', message: 'Pilih kategori' });
  const judul = n.judul.trim();
  if (!judul) g.push({ field: 'judul', message: 'Judul wajib diisi' });
  else if (judul.length > 255) g.push({ field: 'judul', message: 'Judul maksimal 255 karakter' });
  const isbn = n.isbn.trim();
  if (isbn && (isbn.length < 4 || isbn.length > 20)) g.push({ field: 'isbn', message: 'ISBN 4-20 karakter' });
  if (n.pengarang.trim().length > 150) g.push({ field: 'pengarang', message: 'Pengarang maksimal 150 karakter' });
  if (n.penerbit.trim().length > 150) g.push({ field: 'penerbit', message: 'Penerbit maksimal 150 karakter' });
  const tahun = n.tahun_terbit.trim();
  if (tahun && (!/^\d{4}$/.test(tahun) || Number(tahun) < 1900 || Number(tahun) > 2100)) {
    g.push({ field: 'tahun_terbit', message: 'Tahun terbit 1900-2100' });
  }
  if (n.lokasi_rak.trim().length > 50) g.push({ field: 'lokasi_rak', message: 'Lokasi rak maksimal 50 karakter' });
  return g;
}

const opsional = (v: string) => (v.trim() ? v.trim() : undefined);

export function keBodyBuatBuku(n: FormBukuNilai): CreateBukuRequest {
  return {
    id_kategori: n.id_kategori,
    judul: n.judul.trim(),
    ...(opsional(n.isbn) ? { isbn: n.isbn.trim() } : {}),
    ...(opsional(n.pengarang) ? { pengarang: n.pengarang.trim() } : {}),
    ...(opsional(n.penerbit) ? { penerbit: n.penerbit.trim() } : {}),
    ...(opsional(n.tahun_terbit) ? { tahun_terbit: Number(n.tahun_terbit.trim()) } : {}),
    ...(opsional(n.lokasi_rak) ? { lokasi_rak: n.lokasi_rak.trim() } : {}),
  };
}

/** Ubah: kolom opsional yang dikosongkan dikirim `null` agar benar-benar terhapus. */
export const keBodyUbahBuku = (n: FormBukuNilai): UpdateBukuRequest => ({
  id_kategori: n.id_kategori,
  judul: n.judul.trim(),
  isbn: opsional(n.isbn) ?? null,
  pengarang: opsional(n.pengarang) ?? null,
  penerbit: opsional(n.penerbit) ?? null,
  tahun_terbit: opsional(n.tahun_terbit) ? Number(n.tahun_terbit.trim()) : null,
  lokasi_rak: opsional(n.lokasi_rak) ?? null,
});

export function validasiKodeEksemplar(kode: string): string | null {
  return POLA_KODE_EKSEMPLAR.test(kode.trim().toUpperCase()) ? null : 'Kode 2-50 karakter: huruf kapital, angka, titik, garis miring, garis bawah, atau strip';
}

// ───────────────────────────── Sirkulasi ─────────────────────────────

export interface FormPinjamNilai {
  id_peminjam: string;
  kode_eksemplar: string;
  tgl_wajib_kembali: string;
  catatan: string;
}

export function validasiPinjam(n: FormPinjamNilai, hari: string): ApiFieldError[] {
  const g: ApiFieldError[] = [];
  if (!n.id_peminjam) g.push({ field: 'id_peminjam', message: 'Pilih peminjam' });
  const kode = validasiKodeEksemplar(n.kode_eksemplar);
  if (kode) g.push({ field: 'kode_eksemplar', message: kode });
  if (n.tgl_wajib_kembali) {
    if (!POLA_TANGGAL.test(n.tgl_wajib_kembali)) g.push({ field: 'tgl_wajib_kembali', message: 'Tanggal tidak valid' });
    else if (n.tgl_wajib_kembali < hari) g.push({ field: 'tgl_wajib_kembali', message: 'Batas kembali tidak boleh sebelum hari ini' });
  }
  if (n.catatan.trim().length > 500) g.push({ field: 'catatan', message: 'Catatan maksimal 500 karakter' });
  return g;
}

/** Body `POST /perpustakaan/pinjam`: tanggal kosong dibiarkan agar server memakai hari ini + lama pinjam bawaan. */
export function keBodyPinjam(n: FormPinjamNilai): CreatePeminjamanRequest {
  return {
    id_peminjam: n.id_peminjam,
    kode_eksemplar: n.kode_eksemplar.trim().toUpperCase(),
    ...(n.tgl_wajib_kembali ? { tgl_wajib_kembali: n.tgl_wajib_kembali } : {}),
    ...(opsional(n.catatan) ? { catatan: n.catatan.trim() } : {}),
  };
}

/** Eksemplar yang dikembalikan rusak atau hilang perlu dicatat; kondisi `BAIK` tidak dikirim agar server tidak mengubah apa pun. */
export function keBodyKembali(kondisi: KondisiEksemplar, catatan: string) {
  return {
    ...(kondisi !== 'BAIK' ? { kondisi } : {}),
    ...(opsional(catatan) ? { catatan: catatan.trim() } : {}),
  };
}

export const adalahDenda = (p: Pick<PeminjamanItem, 'denda' | 'estimasi_denda'>): boolean => p.denda > 0 || p.estimasi_denda > 0;
