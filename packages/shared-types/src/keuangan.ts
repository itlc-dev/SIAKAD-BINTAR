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
  /** Nama siswa (mengandung), NIS/NISN (berawalan), atau nama jenis tagihan (mengandung). */
  q?: string;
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

// GET /kasir/pembayaran/:id/kwitansi (KSR, BND, AJ, SIS, ORT; BUG-073). SIS hanya miliknya; ORT hanya anaknya.
export interface KwitansiPembayaran {
  id: string;
  no_kwitansi: string;
  created_at: string;
  nominal_bayar: number;
  metode_pembayaran: string;
  no_referensi: string | null;
  catatan: string | null;
  siswa: {
    id: string;
    nama_lengkap: string;
    nis: string | null;
    nisn: string | null;
    nama_rombel: string | null;
  };
  tagihan: {
    id: string;
    jenis_tagihan: string;
    bulan: string | null;
    nama_semester: string;
    nominal_tagihan: number;
    nominal_diskon: number;
    total_tagihan: number;
    total_dibayar: number;
    sisa_tagihan: number;
    status_tagihan: StatusTagihan;
  };
  petugas: {
    nama_lengkap: string;
  };
  sekolah: {
    jenjang: string;
    nama_yayasan: string;
    nama_unit: string;
    alamat: string | null;
  };
  /** QR verifikasi keaslian kwitansi bertanda HMAC menuju PUB-05 `/verifikasi/:token` (PRM-04); null bila secret belum diatur. */
  verifikasi?: {
    token: string;
    url: string;
    qr_data_url: string;
  } | null;
}

// ── Jenis tagihan dan generate tagihan massal (F4-02, KSR-04, KSR-05) ──────────────────────────────────────────────

/**
 * Kategori jenis tagihan. SEMENTARA (GAP-07): daftar kategori resmi belum ditetapkan sekolah. Hanya `SPP` yang menentukan
 * status kartu ujian (`API_AND_DB_LOGIC.md` §3.1, `fn_tunggakan_spp`).
 */
export const KATEGORI_TAGIHAN_LIST = ['SPP', 'KEGIATAN', 'LAINNYA'] as const;
export type KategoriTagihan = (typeof KATEGORI_TAGIHAN_LIST)[number];

/** Frekuensi jenis tagihan berulang. SEMENTARA (GAP-07). Tagihan `BULANAN` wajib diberi `bulan` saat generate. */
export const FREKUENSI_TAGIHAN_LIST = ['BULANAN', 'SEMESTERAN', 'TAHUNAN'] as const;
export type FrekuensiTagihan = (typeof FREKUENSI_TAGIHAN_LIST)[number];

/** Bentuk `bulan` tagihan bulanan: `YYYY-MM` (sama dengan data yang sudah ada; GAP-07). */
export const POLA_BULAN_TAGIHAN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Baris `GET /keuangan/jenis-tagihan` (KSR-04). */
export interface JenisTagihan {
  id: string;
  kode: string;
  nama: string;
  kategori: string;
  nominal_default: number;
  is_recurring: boolean;
  /** Hanya untuk jenis berulang; NULL untuk tagihan sekali bayar. */
  frekuensi: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

// GET /keuangan/jenis-tagihan (BND, AJ, KSR, KS). Paginated; `aktif=true` hanya jenis aktif; `q` mencari kode atau nama.
export interface DaftarJenisTagihanQuery {
  q?: string;
  aktif?: boolean;
  page?: number;
  limit?: number;
}

/**
 * POST /keuangan/jenis-tagihan (BND, AJ). `kode` unik, disimpan huruf besar. `nominal_default` > 0. `frekuensi` wajib bila
 * `is_recurring`, dan diabaikan (NULL) bila tidak berulang. Tidak ada hapus: nonaktifkan lewat `is_active`.
 * Mengubah `nominal_default` tidak mengubah tagihan yang sudah dibuat.
 */
export interface CreateJenisTagihanRequest {
  kode: string;
  nama: string;
  kategori: KategoriTagihan;
  nominal_default: number;
  is_recurring: boolean;
  frekuensi?: FrekuensiTagihan | null;
  is_active?: boolean;
}

// PATCH /keuangan/jenis-tagihan/:id (BND, AJ). Hanya field yang dikirim yang berubah.
export type UpdateJenisTagihanRequest = Partial<CreateJenisTagihanRequest>;

/**
 * POST /keuangan/tagihan/generate dan GET /keuangan/tagihan/generate/pratinjau (BND, AJ). Sasaran: siswa AKTIF dengan penempatan
 * AKTIF di rombel semester itu (atau satu rombel). Idempoten per siswa + jenis + semester + bulan (`ux_tagihan_periode`): generate
 * ulang tidak menambah tagihan. `bulan` (`YYYY-MM`) wajib untuk jenis berfrekuensi `BULANAN`, tidak boleh untuk jenis lain, dan
 * harus berada di dalam rentang tanggal semester. Nominal dari `nominal_default` jenis tagihan, diskon 0.
 */
export interface GenerateTagihanRequest {
  id_jenis_tagihan: string;
  id_semester: string;
  bulan?: string | null;
  /** YYYY-MM-DD */
  tgl_jatuh_tempo: string;
  id_rombel?: string;
}

/** Periode ujian aktif semester itu yang mulai pada atau setelah jatuh tempo: tagihan SPP yang belum lunas akan memblokir kartunya. */
export interface PeriodeUjianTerdampak {
  jenis_ujian: string;
  tgl_mulai: string;
  tgl_selesai: string;
}

export interface PratinjauGenerateTagihan {
  jenis_tagihan: string;
  kategori: string;
  nominal: number;
  /** Siswa aktif sasaran. */
  sasaran: number;
  /** Sasaran yang sudah punya tagihan yang sama (akan dilewati). */
  sudah_ada: number;
  akan_dibuat: number;
  periode_ujian_terdampak: PeriodeUjianTerdampak | null;
}

export interface GenerateTagihanHasil {
  dibuat: number;
  dilewati: number;
  periode_ujian_terdampak: PeriodeUjianTerdampak | null;
}

// ── Laporan Keuangan Unit (KSR-07A): harian per shift + ringkasan periode & tunggakan ──────────────────────────────
// Nilai uang dikirim sebagai string desimal ("150000.00") agar presisi NUMERIC(15,2) terjaga tanpa drift float.

export interface LaporanPerJenisItem {
  jenis_tagihan: string;
  /** Total penerimaan dalam format desimal (mis. "150000.00"). */
  total: string;
  jumlah_transaksi: number;
}

export interface LaporanHarianShiftItem {
  id_shift: string;
  nama_petugas: string;
  waktu_buka: string;
  waktu_tutup: string | null;
  saldo_awal: string;
  saldo_akhir: string | null;
  total_penerimaan: string;
  jumlah_transaksi: number;
  status_shift: StatusShift;
  catatan_penutupan: string | null;
  /** `true` bila shift sudah ditutup dan terhitung di `ringkasan` & `per_jenis`; `false` bila masih BUKA. */
  masuk_laporan: boolean;
}

export interface LaporanHarianRingkasan {
  /** Total penerimaan dari shift yang sudah ditutup pada tanggal tersebut (string desimal). */
  total_penerimaan: string;
  jumlah_transaksi: number;
  jumlah_shift_tutup: number;
  jumlah_shift_buka: number;
}

/** Respons `GET /keuangan/laporan/harian?tanggal=YYYY-MM-DD` (BND, KS, AJ; KSR-07A). */
export interface LaporanHarianResponse {
  tanggal: string;
  ringkasan: LaporanHarianRingkasan;
  per_shift: LaporanHarianShiftItem[];
  per_jenis: LaporanPerJenisItem[];
  /** Peringatan saat ada shift berstatus BUKA yang belum masuk total laporan harian; null bila semua tutup. */
  catatan_shift_terbuka: string | null;
}

export interface TunggakanSiswaItem {
  id_siswa: string;
  nama_siswa: string;
  nis: string | null;
  nama_rombel: string | null;
  jumlah_tagihan: number;
  /** Total sisa tagihan jatuh tempo yang belum lunas (string desimal). */
  total_tunggakan: string;
  /** Tanggal jatuh tempo tagihan tertua (`YYYY-MM-DD`). */
  jatuh_tempo_terlama: string;
}

/** Respons `GET /keuangan/laporan/ringkasan?dari=YYYY-MM-DD&sampai=YYYY-MM-DD` (BND, KS, AJ; KSR-07A). */
export interface LaporanRingkasanKeuanganResponse {
  dari: string;
  sampai: string;
  total_penerimaan: string;
  jumlah_transaksi: number;
  total_tunggakan: string;
  jumlah_siswa_menunggak: number;
  jumlah_dispensasi_aktif: number;
  per_jenis: LaporanPerJenisItem[];
  tunggakan_terbesar: TunggakanSiswaItem[];
}
