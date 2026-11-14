/**
 * Kontrak modul `keuangan` (route `/keuangan` dan `/kasir`; sprint MVP Putaran 5, F4-05 bagian SPP).
 * Sumber: API_AND_DB_LOGIC.md §1.2 baris Keuangan/Kasir, §3.1; usulan.md USL-023 (KEP-10: Idempotency-Key opsi A);
 * SQL 10_kasir_kartu.sql (sp_bayar_tagihan, fn_tunggakan_spp).
 */

/** `tagihan_spp.status_tagihan`. LUNAS dan BATAL tidak bisa dibayar. */
export const STATUS_TAGIHAN_LIST = ['BELUM_BAYAR', 'SEBAGIAN', 'LUNAS', 'BATAL'] as const;
export type StatusTagihan = (typeof STATUS_TAGIHAN_LIST)[number];

/** `pembayaran.metode_pembayaran`. */
export const METODE_PEMBAYARAN_LIST = ['TUNAI', 'TRANSFER', 'QRIS'] as const;
export type MetodePembayaran = (typeof METODE_PEMBAYARAN_LIST)[number];

/** `shift_kasir.status_shift`. Satu shift BUKA per petugas. */
export const STATUS_SHIFT_LIST = ['BUKA', 'TUTUP'] as const;
export type StatusShift = (typeof STATUS_SHIFT_LIST)[number];

/**
 * Header wajib `POST /kasir/pembayaran` (USL-023): 16-64 karakter `[A-Za-z0-9_-]`, unik per petugas dan jenjang, TTL 24 jam.
 * Kunci + isi sama -> respons tersimpan + header `Idempotent-Replayed: true`. Kunci sama + isi beda -> 422. 5xx tidak disimpan.
 */
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
export const IDEMPOTENT_REPLAYED_HEADER = 'Idempotent-Replayed';
export const IDEMPOTENCY_KEY_POLA = /^[A-Za-z0-9_-]{16,64}$/;

export interface TagihanBaris {
  id: string;
  id_siswa: string;
  nama_siswa: string;
  nis: string | null;
  nisn: string | null;
  id_semester: string;
  jenis_tagihan: string;
  /** `YYYY-MM` untuk SPP bulanan; NULL untuk tagihan sekali bayar. */
  bulan: string | null;
  nominal_tagihan: number;
  nominal_diskon: number;
  total_tagihan: number;
  total_dibayar: number;
  sisa_tagihan: number;
  tgl_jatuh_tempo: string;
  status_tagihan: StatusTagihan;
  /** Jatuh tempo sudah lewat dan belum lunas. */
  terlambat: boolean;
}

// GET /keuangan/tagihan (KSR, BND, AJ, KS). Paginated.
export interface DaftarTagihanQuery {
  id_siswa?: string;
  id_semester?: string;
  status?: StatusTagihan;
  page?: number;
  limit?: number;
}

// GET /keuangan/tagihan/saya (SIS: dirinya; ORT: `id_siswa` anak wajib).
export interface TagihanSaya {
  id_siswa: string;
  nama_siswa: string;
  /** Jumlah sisa tagihan SPP yang sudah jatuh tempo. */
  total_tunggakan: number;
  tagihan: TagihanBaris[];
}

export interface PembayaranRingkas {
  id: string;
  no_kwitansi: string;
  id_tagihan: string;
  nama_siswa: string;
  bulan: string | null;
  nominal_bayar: number;
  metode_pembayaran: string;
  created_at: string;
}

export interface ShiftKasir {
  id: string;
  waktu_buka: string;
  waktu_tutup: string | null;
  saldo_awal: number;
  saldo_akhir: number | null;
  total_penerimaan: number;
  status_shift: StatusShift;
  catatan_penutupan: string | null;
}

// GET /kasir/shift/aktif: shift BUKA milik petugas, atau null.
export interface ShiftAktif extends ShiftKasir {
  jumlah_transaksi: number;
  /** 10 pembayaran terakhir di shift ini (KSR-01). */
  pembayaran_terbaru: PembayaranRingkas[];
}

// POST /kasir/shift/buka. Sudah ada shift BUKA = 409.
export interface BukaShiftRequest {
  saldo_awal?: number;
}

// POST /kasir/shift/:id/tutup. Selisih (saldo_awal + penerimaan - saldo_akhir) tidak nol: catatan_penutupan wajib (422).
export interface TutupShiftRequest {
  saldo_akhir: number;
  catatan_penutupan?: string;
}

// GET /kasir/siswa?q= (GAP-04): cari siswa aktif berdasarkan nama, NIS, atau NISN untuk layar pembayaran.
export interface SiswaKasir {
  id: string;
  nama_lengkap: string;
  nis: string | null;
  nisn: string | null;
  nama_rombel: string | null;
  total_tunggakan: number;
}

export interface ItemPembayaran {
  id_tagihan: string;
  nominal: number;
}

// POST /kasir/pembayaran (KSR). Header Idempotency-Key wajib. Semua item dalam satu transaksi, diproses urut id_tagihan.
export interface BayarRequest {
  id_shift_kasir: string;
  items: ItemPembayaran[];
  metode_pembayaran: MetodePembayaran;
  no_referensi?: string;
  catatan?: string;
}

export interface BayarHasil {
  total: number;
  pembayaran: PembayaranRingkas[];
}
