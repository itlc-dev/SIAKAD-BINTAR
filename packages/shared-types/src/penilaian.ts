/**
 * Kontrak modul `penilaian` (F5-02, R3: Kurikulum Merdeka & K13).
 * Sumber: API_AND_DB_LOGIC.md §1.2 baris Penilaian/Rapor, §1.3 (`/penilaian/sumatif/grid`, `/penilaian/k13/grid`, `/penilaian/periode-input`),
 * §3.6 (periode input), §6.3 (optimistic lock `versi`). Tabel: `penilaian_sumatif`, `penilaian_formatif`, `penilaian_k13`, `periode_input_nilai`.
 */

/** Sama dengan CHECK `penilaian_sumatif.jenis_sumatif`. SLM per TP, STS tengah semester, SAS akhir semester. */
export const JENIS_SUMATIF_LIST = ['SLM', 'STS', 'SAS'] as const;
export type JenisSumatif = (typeof JENIS_SUMATIF_LIST)[number];

/** Sama dengan CHECK `penilaian_k13.aspek`. */
export const ASPEK_K13_LIST = ['PENGETAHUAN', 'KETERAMPILAN'] as const;
export type AspekK13 = (typeof ASPEK_K13_LIST)[number];

/** Jenis nilai K13 per aspek (CHECK `ck_k13_aspek_jenis`). */
export const JENIS_K13_PENGETAHUAN_LIST = ['HARIAN', 'PTS', 'PAS'] as const;
export type JenisK13Pengetahuan = (typeof JENIS_K13_PENGETAHUAN_LIST)[number];
export const JENIS_K13_KETERAMPILAN_LIST = ['PRAKTIK', 'PRODUK', 'PROYEK', 'PORTOFOLIO'] as const;
export type JenisK13Keterampilan = (typeof JENIS_K13_KETERAMPILAN_LIST)[number];
export const JENIS_K13_LIST = [...JENIS_K13_PENGETAHUAN_LIST, ...JENIS_K13_KETERAMPILAN_LIST] as const;
export type JenisNilaiK13 = (typeof JENIS_K13_LIST)[number];

/** Kunci unik satu sel grid K13: `<ASPEK>:<JENIS>:<URUTAN>`, mis. `PENGETAHUAN:HARIAN:1`. */
export const kunciK13 = (aspek: AspekK13, jenis: JenisNilaiK13, urutan: number): string => `${aspek}:${jenis}:${urutan}`;

/** Aspek yang sah untuk satu jenis nilai K13. */
export function aspekUntukJenisK13(jenis: JenisNilaiK13): AspekK13 {
  return (JENIS_K13_PENGETAHUAN_LIST as readonly string[]).includes(jenis) ? 'PENGETAHUAN' : 'KETERAMPILAN';
}

/** Sama dengan CHECK `periode_input_nilai.jenis`. HARIAN = formatif, SLM, dan penilaian harian/keterampilan K13. */
export const JENIS_PERIODE_INPUT_LIST = ['HARIAN', 'STS', 'SAS', 'KOKURIKULER'] as const;
export type JenisPeriodeInput = (typeof JENIS_PERIODE_INPUT_LIST)[number];

/** `kurikulum.jenis_penilaian` rombel: MERDEKA (sumatif/formatif) atau K13 (pengetahuan/keterampilan). */
export type JenisKurikulum = 'MERDEKA' | 'K13';

/** Batas nilai (domain `nilai_angka` = numeric(5,2) 0-100). Divalidasi DTO dan database. */
export const NILAI_MIN = 0;
export const NILAI_MAKS = 100;

/** Kepala grid: pengampu yang sedang dinilai. */
export interface PengampuNilaiInfo {
  id: string;
  id_semester: string;
  id_rombel: string;
  nama_rombel: string;
  id_mata_pelajaran: string;
  nama_mapel: string;
  tingkat: string;
  /** Null bila kurikulum rombel belum diatur. */
  jenis_kurikulum: JenisKurikulum | null;
}

/** Satu sel nilai. `versi` null = sel belum pernah diisi (simpan pertama = INSERT). */
export interface SelNilai {
  nilai: number | null;
  versi: number | null;
}

/**
 * Kolom grid sumatif. `kunci` = `SLM:<id_tp>`, `STS`, atau `SAS`; dipakai sebagai kunci `sel` dan di `errors[].field`
 * (`nilai[<id_siswa>][<kunci>]`).
 */
export interface KolomSumatif {
  kunci: string;
  jenis_sumatif: JenisSumatif;
  id_tujuan_pembelajaran: string | null;
  id_lingkup_materi: string | null;
  /** `kode_tp` untuk SLM, `STS`/`SAS` untuk lainnya. */
  kode: string;
  /** Deskripsi TP atau nama ujian, untuk tooltip kepala kolom. */
  label: string;
  /** Nama lingkup materi (pengelompok kepala kolom SLM). */
  nama_lingkup_materi: string | null;
  /** Diisi jika TP khusus milik rombel ini (boleh dihapus bersama kolom, FITUR-03). */
  id_rombel_tp?: string | null;
}

export interface BarisNilai<S> {
  id_siswa: string;
  nomor_urut: number | null;
  nis: string | null;
  nama_lengkap: string;
  /** Rapor mapel siswa ini sudah dikunci (disetujui): baris baca-saja (GAP-26). */
  terkunci: boolean;
  sel: S;
}

// GET /penilaian/sumatif/grid?id_pengampu= (GM pengampu sendiri, AJ). Baris = siswa AKTIF rombel, urut nomor_urut.
export interface SumatifGrid {
  pengampu: PengampuNilaiInfo;
  /** SLM per TP (urut LM lalu TP), lalu STS, lalu SAS. Kosong bila kurikulum bukan MERDEKA. */
  kolom: KolomSumatif[];
  baris: BarisNilai<Record<string, SelNilai>>[];
}

/** Satu sel yang diubah. `nilai` null = hapus nilai yang sudah ada. `versi` = versi yang dipegang klien (null untuk sel baru). */
export interface SimpanSumatifItem {
  id_siswa: string;
  jenis_sumatif: JenisSumatif;
  /** Wajib untuk SLM, null untuk STS/SAS. */
  id_tujuan_pembelajaran: string | null;
  nilai: number | null;
  versi: number | null;
}

// PUT /penilaian/sumatif/grid?id_pengampu= (GM pengampu sendiri, AJ). Satu transaksi; satu sel usang = 409 seluruhnya,
// `errors[]` berisi sel yang usang (`field = nilai[<id_siswa>][<kunci>]`). Periode input ditutup = 423 (AJ wajib `alasan_override`, 422 bila kosong). Nilai di luar 0-100 = 400.
export interface SimpanSumatifRequest {
  items: SimpanSumatifItem[];
  /** Wajib (3-500 karakter) bila ADMIN_JENJANG/SUPER_ADMIN menyimpan saat periode input ditutup (K-13, BUG-117). */
  alasan_override?: string;
}

/** Sel setelah disimpan: versi baru dipakai untuk simpan berikutnya. */
export interface SelTersimpan {
  id_siswa: string;
  kunci: string;
  nilai: number | null;
  versi: number | null;
}

export interface SimpanNilaiHasil {
  disimpan: number;
  dihapus: number;
  sel: SelTersimpan[];
}

// GET /penilaian/formatif?id_pengampu=&id_tp= (GM pengampu sendiri, AJ). Satu kolom (TP terpilih); kunci sel = id_tp.
export interface FormatifGrid {
  pengampu: PengampuNilaiInfo;
  tujuan_pembelajaran: { id: string; kode_tp: string; deskripsi_tp: string; nama_lingkup_materi: string | null }[];
  id_tp: string;
  baris: BarisNilai<SelNilai & { teknik_penilaian: string | null }>[];
}

export interface SimpanFormatifItem {
  id_siswa: string;
  nilai: number | null;
  versi: number | null;
  /** Teknik bebas (GAP-07 belum diputuskan). Kosong = tidak diubah, atau null untuk sel baru. */
  teknik_penilaian?: string | null;
}

// PUT /penilaian/formatif?id_pengampu=&id_tp= (aturan 409/423/400 sama dengan grid sumatif; kunci sel = id_tp).
export interface SimpanFormatifRequest {
  items: SimpanFormatifItem[];
  /** Wajib (3-500 karakter) bila ADMIN_JENJANG/SUPER_ADMIN menyimpan saat periode input HARIAN ditutup (K-13, BUG-117). */
  alasan_override?: string;
}

export interface PeriodeInputNilai {
  id: string;
  id_semester: string;
  /** Null = semua rombel. */
  id_rombel: string | null;
  nama_rombel: string | null;
  jenis: JenisPeriodeInput;
  mulai: string;
  selesai: string;
  /** Sekarang di dalam rentang [mulai, selesai). */
  berlaku: boolean;
  created_at: string;
}

// GET /penilaian/periode-input?id_semester= (AJ, WK, GM). Kosong = semester aktif.
export interface ListPeriodeInputQuery {
  id_semester?: string;
}

// POST /penilaian/periode-input (AJ, WK). Tumpang tindih dengan periode lain (semester + jenis + rombel sama) = 409.
// Selama ada periode untuk kombinasi itu, nilai hanya bisa diubah di dalam rentang (di luar = 423), kecuali AJ.
export interface CreatePeriodeInputRequest {
  id_semester?: string;
  id_rombel?: string | null;
  jenis: JenisPeriodeInput;
  /** ISO 8601. */
  mulai: string;
  selesai: string;
}

/** `PATCH /penilaian/periode-input/:id` (FITUR-02 / AUD-14). `id_semester` immutable. */
export interface UpdatePeriodeInputRequest {
  id_rombel?: string | null;
  jenis?: JenisPeriodeInput;
  mulai?: string;
  selesai?: string;
}

/** `POST /penilaian/sumatif/hapus-kolom` (FITUR-03 / AUD-03). `id_semester` diturunkan dari `pengampu_mapel`. */
export interface HapusKolomSumatifRequest {
  id_pengampu: string;
  jenis_sumatif: JenisSumatif;
  id_tujuan_pembelajaran?: string | null;
  /** Opsional: hapus juga TP khusus rombel bila 0 referensi tersisa. */
  hapus_tp_rombel?: boolean;
  alasan_override?: string;
}

/** `POST /penilaian/k13/hapus-kolom` (FITUR-03 / AUD-03 / AUD-08). */
export interface HapusKolomK13Request {
  id_pengampu: string;
  aspek: AspekK13;
  jenis: JenisNilaiK13;
  urutan: number;
  alasan_override?: string;
}

export interface HapusKolomHasil {
  terhapus: number;
  dilewati_terkunci: number;
  tp_dihapus?: boolean;
}

// ─── Grid K13: Pengetahuan & Keterampilan (`/penilaian/k13/grid`) ────────────────────────────────────────────────

export interface KolomK13 {
  /** `<ASPEK>:<JENIS>:<URUTAN>`, sama dengan hasil `kunciK13(...)`. */
  kunci: string;
  aspek: AspekK13;
  jenis: JenisNilaiK13;
  urutan: number;
  /** Label singkat kepala kolom (mis. `PH1`, `PTS`, `PAS`, `PRK1`). */
  kode: string;
  /** Keterangan lengkap untuk tooltip kepala kolom. */
  label: string;
}

/** Ringkasan konfigurasi bobot aktif yang berlaku untuk mapel & kelas ini (untuk pratinjau nilai P, K, NA di grid K13). */
export interface K13BobotInfo {
  kkm: number | null;
  bobot_tambahan: Record<string, number>;
}

// GET /penilaian/k13/grid?id_pengampu= (GM pengampu sendiri, WLK, AJ, KS, WK). Kosong bila kurikulum bukan K13.
export interface K13Grid {
  pengampu: PengampuNilaiInfo;
  /** Null bila bobot nilai belum dikonfigurasi untuk mapel/jenjang ini. */
  bobot: K13BobotInfo | null;
  kolom: KolomK13[];
  baris: BarisNilai<Record<string, SelNilai>>[];
}

/** Satu sel nilai K13 yang diubah. `nilai` null = hapus; `versi` null = sel baru. */
export interface SimpanK13Item {
  id_siswa: string;
  aspek: AspekK13;
  jenis: JenisNilaiK13;
  urutan: number;
  nilai: number | null;
  versi: number | null;
}

// PUT /penilaian/k13/grid?id_pengampu= (GM pengampu sendiri, AJ). Aturan 409/423/400 sama dengan grid sumatif.
export interface SimpanK13Request {
  items: SimpanK13Item[];
  alasan_override?: string;
}
