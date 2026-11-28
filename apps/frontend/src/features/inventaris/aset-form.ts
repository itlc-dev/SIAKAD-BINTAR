import type {
  ApiFieldError,
  Aset,
  CreateAsetRequest,
  CreatePemeliharaanRequest,
  PemeliharaanAset,
  UpdateAsetRequest,
} from '@siakad/shared-types';

/**
 * Logika murni ADM-34 Inventaris Aset & Pemeliharaan (tanpa React dan tanpa `window`).
 * Selaras dengan `CreateAsetDto`, `UpdateAsetDto`, dan `CreatePemeliharaanDto` di backend.
 */
export const TAHUN_ASET_MIN = 1900;
export const TAHUN_ASET_MAKS = 2100;
export const NOMINAL_ASET_MAKS = 9_999_999_999_999.99;

/** Nilai teks bebas (GAP-07) dengan saran baku untuk kemudahan pengisian. */
export const SARAN_KONDISI_ASET = ['BAIK', 'RUSAK_RINGAN', 'RUSAK_BERAT'] as const;
export const SARAN_STATUS_ASET = ['AKTIF', 'DIPINJAM', 'DIPERBAIKI', 'DIHAPUSBUKUKAN'] as const;
export const SARAN_SUMBER_DANA = ['BOS', 'Yayasan', 'Hibah', 'Komite', 'Lainnya'] as const;
export const SARAN_JENIS_PEMELIHARAAN = ['RUTIN', 'PERBAIKAN', 'PENGGANTIAN', 'INSPEKSI'] as const;

export interface FormAsetNilai {
  kode_aset: string;
  nama_aset: string;
  id_kategori: string;
  id_ruangan: string;
  merk: string;
  tahun_perolehan: string;
  harga_perolehan: string;
  sumber_dana: string;
  kondisi: string;
  status: string;
  catatan: string;
}

export const FORM_ASET_AWAL: FormAsetNilai = {
  kode_aset: '',
  nama_aset: '',
  id_kategori: '',
  id_ruangan: '',
  merk: '',
  tahun_perolehan: '',
  harga_perolehan: '',
  sumber_dana: '',
  kondisi: 'BAIK',
  status: 'AKTIF',
  catatan: '',
};

export interface FormPemeliharaanNilai {
  tanggal: string;
  jenis_pemeliharaan: string;
  deskripsi: string;
  biaya: string;
  id_penanggung_jawab: string;
}

export const formPemeliharaanAwal = (tanggalDefault: string): FormPemeliharaanNilai => ({
  tanggal: tanggalDefault,
  jenis_pemeliharaan: '',
  deskripsi: '',
  biaya: '',
  id_penanggung_jawab: '',
});

const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const POLA_DESIMAL_2 = /^\d+(?:\.\d{1,2})?$/;

export function dariAsetKeForm(a: Aset): FormAsetNilai {
  return {
    kode_aset: a.kode_aset,
    nama_aset: a.nama_aset,
    id_kategori: a.id_kategori,
    id_ruangan: a.id_ruangan ?? '',
    merk: a.merk ?? '',
    tahun_perolehan: a.tahun_perolehan === null ? '' : String(a.tahun_perolehan),
    harga_perolehan: a.harga_perolehan === null ? '' : String(a.harga_perolehan),
    sumber_dana: a.sumber_dana ?? '',
    kondisi: a.kondisi,
    status: a.status,
    catatan: a.catatan ?? '',
  };
}

/**
 * Mengurai nominal rupiah opsional (boleh memakai koma atau titik desimal maksimal 2 angka di belakang koma).
 * Mengembalikan `null` jika kosong, angka >= 0 jika sah, atau `'TIDAK_VALID'` jika format/rentang salah.
 */
export function parseNominalOpsional(teks: string): number | null | 'TIDAK_VALID' {
  const bersih = teks.trim().replace(/\s+/g, '');
  if (!bersih) return null;
  const normal = bersih.replace(',', '.');
  if (!POLA_DESIMAL_2.test(normal)) return 'TIDAK_VALID';
  const n = Number(normal);
  if (!Number.isFinite(n) || n < 0 || n > NOMINAL_ASET_MAKS) return 'TIDAK_VALID';
  return n;
}

/** Format rupiah Indonesia: `1500000` → `Rp 1.500.000`, `1500000.5` → `Rp 1.500.000,5`. */
export function formatRupiah(n: number | null | undefined): string {
  if (n === null || n === undefined) return '-';
  return `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(n)}`;
}

export function warnaKondisiAset(kondisi: string): 'success' | 'warning' | 'danger' | 'secondary' {
  const k = kondisi.trim().toUpperCase();
  if (k === 'BAIK') return 'success';
  if (k.includes('BERAT') || k === 'TIDAK BAIK' || k === 'RUSAK') return 'danger';
  if (k.includes('RINGAN') || k.includes('SEDANG')) return 'warning';
  return 'secondary';
}

export function warnaStatusAset(status: string): 'success' | 'info' | 'warning' | 'secondary' {
  const s = status.trim().toUpperCase();
  if (s === 'AKTIF') return 'success';
  if (s === 'DIPINJAM') return 'info';
  if (s === 'DIPERBAIKI' || s === 'PERAWATAN') return 'warning';
  return 'secondary';
}

export function validasiFormAset(nilai: FormAsetNilai): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  const kode = nilai.kode_aset.trim();
  const nama = nilai.nama_aset.trim();
  const kategori = nilai.id_kategori.trim();
  const merk = nilai.merk.trim();
  const tahun = nilai.tahun_perolehan.trim();
  const sumber = nilai.sumber_dana.trim();
  const kondisi = nilai.kondisi.trim();
  const status = nilai.status.trim();
  const catatan = nilai.catatan.trim();

  if (!kode) galat.push({ field: 'kode_aset', message: 'Kode aset wajib diisi' });
  else if (kode.length > 50) galat.push({ field: 'kode_aset', message: 'Kode aset maksimal 50 karakter' });

  if (!nama) galat.push({ field: 'nama_aset', message: 'Nama aset wajib diisi' });
  else if (nama.length > 200) galat.push({ field: 'nama_aset', message: 'Nama aset maksimal 200 karakter' });

  if (!kategori) galat.push({ field: 'id_kategori', message: 'Kategori aset wajib dipilih' });

  if (merk.length > 100) galat.push({ field: 'merk', message: 'Merk maksimal 100 karakter' });

  if (tahun) {
    if (!/^\d{4}$/.test(tahun)) {
      galat.push({ field: 'tahun_perolehan', message: `Tahun perolehan harus 4 digit (${TAHUN_ASET_MIN}–${TAHUN_ASET_MAKS})` });
    } else {
      const t = Number(tahun);
      if (t < TAHUN_ASET_MIN || t > TAHUN_ASET_MAKS) {
        galat.push({ field: 'tahun_perolehan', message: `Tahun perolehan antara ${TAHUN_ASET_MIN} dan ${TAHUN_ASET_MAKS}` });
      }
    }
  }

  if (parseNominalOpsional(nilai.harga_perolehan) === 'TIDAK_VALID') {
    galat.push({ field: 'harga_perolehan', message: 'Harga perolehan harus angka >= 0 (maksimal 2 desimal)' });
  }

  if (sumber.length > 50) galat.push({ field: 'sumber_dana', message: 'Sumber dana maksimal 50 karakter' });

  if (!kondisi) galat.push({ field: 'kondisi', message: 'Kondisi wajib diisi' });
  else if (kondisi.length > 15) galat.push({ field: 'kondisi', message: 'Kondisi maksimal 15 karakter' });

  if (!status) galat.push({ field: 'status', message: 'Status wajib diisi' });
  else if (status.length > 15) galat.push({ field: 'status', message: 'Status maksimal 15 karakter' });

  if (catatan.length > 2000) galat.push({ field: 'catatan', message: 'Catatan maksimal 2000 karakter' });

  return galat;
}

export function keBodyCreateAset(nilai: FormAsetNilai): CreateAsetRequest {
  const harga = parseNominalOpsional(nilai.harga_perolehan);
  const tahun = nilai.tahun_perolehan.trim();
  const body: CreateAsetRequest = {
    kode_aset: nilai.kode_aset.trim(),
    nama_aset: nilai.nama_aset.trim(),
    id_kategori: nilai.id_kategori.trim(),
    kondisi: nilai.kondisi.trim() || 'BAIK',
    status: nilai.status.trim() || 'AKTIF',
  };
  if (nilai.id_ruangan.trim()) body.id_ruangan = nilai.id_ruangan.trim();
  if (nilai.merk.trim()) body.merk = nilai.merk.trim();
  if (tahun) body.tahun_perolehan = Number(tahun);
  if (typeof harga === 'number') body.harga_perolehan = harga;
  if (nilai.sumber_dana.trim()) body.sumber_dana = nilai.sumber_dana.trim();
  if (nilai.catatan.trim()) body.catatan = nilai.catatan.trim();
  return body;
}

/** PATCH: kolom opsional yang dikosongkan dikirim `null` supaya benar-benar dikosongkan di DB. */
export function keBodyUpdateAset(nilai: FormAsetNilai): UpdateAsetRequest {
  const harga = parseNominalOpsional(nilai.harga_perolehan);
  const tahun = nilai.tahun_perolehan.trim();
  return {
    kode_aset: nilai.kode_aset.trim(),
    nama_aset: nilai.nama_aset.trim(),
    id_kategori: nilai.id_kategori.trim(),
    id_ruangan: nilai.id_ruangan.trim() || null,
    merk: nilai.merk.trim() || null,
    tahun_perolehan: tahun ? Number(tahun) : null,
    harga_perolehan: typeof harga === 'number' ? harga : null,
    sumber_dana: nilai.sumber_dana.trim() || null,
    kondisi: nilai.kondisi.trim(),
    status: nilai.status.trim(),
    catatan: nilai.catatan.trim() || null,
  };
}

export function validasiFormPemeliharaan(nilai: FormPemeliharaanNilai): ApiFieldError[] {
  const galat: ApiFieldError[] = [];
  const tanggal = nilai.tanggal.trim();
  const jenis = nilai.jenis_pemeliharaan.trim();
  const deskripsi = nilai.deskripsi.trim();

  if (!tanggal) galat.push({ field: 'tanggal', message: 'Tanggal pemeliharaan wajib diisi' });
  else if (!POLA_TANGGAL.test(tanggal)) galat.push({ field: 'tanggal', message: 'Tanggal harus berformat YYYY-MM-DD' });

  if (!jenis) galat.push({ field: 'jenis_pemeliharaan', message: 'Jenis pemeliharaan wajib diisi' });
  else if (jenis.length > 30) galat.push({ field: 'jenis_pemeliharaan', message: 'Jenis pemeliharaan maksimal 30 karakter' });

  if (deskripsi.length > 2000) galat.push({ field: 'deskripsi', message: 'Deskripsi maksimal 2000 karakter' });

  if (parseNominalOpsional(nilai.biaya) === 'TIDAK_VALID') {
    galat.push({ field: 'biaya', message: 'Biaya harus angka >= 0 (maksimal 2 desimal)' });
  }

  return galat;
}

export function keBodyCreatePemeliharaan(nilai: FormPemeliharaanNilai): CreatePemeliharaanRequest {
  const biaya = parseNominalOpsional(nilai.biaya);
  const body: CreatePemeliharaanRequest = {
    tanggal: nilai.tanggal.trim(),
    jenis_pemeliharaan: nilai.jenis_pemeliharaan.trim(),
  };
  if (nilai.deskripsi.trim()) body.deskripsi = nilai.deskripsi.trim();
  if (typeof biaya === 'number') body.biaya = biaya;
  if (nilai.id_penanggung_jawab.trim()) body.id_penanggung_jawab = nilai.id_penanggung_jawab.trim();
  return body;
}

export function totalBiayaPemeliharaan(daftar: readonly Pick<PemeliharaanAset, 'biaya'>[]): number {
  return daftar.reduce((acc, item) => acc + (item.biaya ?? 0), 0);
}
