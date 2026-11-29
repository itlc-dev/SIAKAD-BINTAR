import type { Agama } from './siswa';
import type { Fase, ProgramKeahlian } from './kelas';

/**
 * Kontrak modul `kurikulum` bagian mata pelajaran dan pengampu (F3-02 MVP, sprint Putaran 1).
 * Sumber: API_AND_DB_LOGIC.md §1 baris Kurikulum/TP (`/mapel`, `/pengampu`), erd.md `mata_pelajaran`, `pengampu_mapel`.
 * Lingkup materi, TP, bobot, dan `/kurikulum/berlaku` menyusul (di luar MVP).
 */

/** Sama dengan CHECK `mata_pelajaran.kelompok_mapel`. */
export const KELOMPOK_MAPEL_LIST = ['UMUM', 'PILIHAN', 'MULOK', 'KEJURUAN'] as const;
export type KelompokMapel = (typeof KELOMPOK_MAPEL_LIST)[number];

export interface MataPelajaran {
  id: string;
  id_induk: string | null;
  kode_mapel: string;
  nama_mapel: string;
  /** Nama yang dicetak di rapor bila berbeda dari `nama_mapel`. */
  nama_rapor: string | null;
  kelompok_mapel: KelompokMapel;
  tingkat: string | null;
  fase: Fase | null;
  jam_per_minggu: number | null;
  program_keahlian: ProgramKeahlian | null;
  urutan_rapor: number;
  is_muatan_lokal: boolean;
  /** Mapel khusus satu agama (mis. Pendidikan Agama Islam): hanya siswa beragama itu yang wajib bernilai. Kosong = semua siswa (BUG-110). */
  untuk_agama: Agama | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

// GET /mapel (AJ, WK, GM). Urut `urutan_rapor`, lalu `kode_mapel`.
export interface ListMapelQuery {
  /** Mencari kode atau nama (`ILIKE`). */
  q?: string;
  tingkat?: string;
  kelompok_mapel?: KelompokMapel;
  is_active?: boolean;
  page?: number;
  limit?: number;
}

// POST /mapel (AJ, WK). `kode_mapel` unik per jenjang (409 bila sudah ada).
export interface CreateMapelRequest {
  kode_mapel: string;
  nama_mapel: string;
  nama_rapor?: string;
  kelompok_mapel?: KelompokMapel;
  tingkat?: string;
  fase?: Fase;
  jam_per_minggu?: number;
  /** Hanya SMK. */
  program_keahlian?: ProgramKeahlian;
  urutan_rapor?: number;
  is_muatan_lokal?: boolean;
  /** Khusus satu agama (BUG-110). */
  untuk_agama?: Agama;
}

// PATCH /mapel/:id (AJ, WK). Menonaktifkan mapel (`is_active: false`) tidak menghapus pengampu dan nilai lama. `untuk_agama: null` mengosongkan.
export type UpdateMapelRequest = Partial<Omit<CreateMapelRequest, 'kode_mapel' | 'untuk_agama'>> & { is_active?: boolean; untuk_agama?: Agama | null };

/** Baris `GET /pengampu`, dengan nama untuk ditampilkan. */
export interface Pengampu {
  id: string;
  id_guru: string;
  id_mata_pelajaran: string;
  id_rombel: string;
  id_semester: string;
  is_active: boolean;
  nama_guru: string;
  kode_mapel: string;
  nama_mapel: string;
  nama_rombel: string;
  /** Tingkat kelas rombel (mis. '10', '11', '12') untuk filter bertingkat di halaman input nilai. */
  tingkat?: string;
  created_at: string;
}

// GET /pengampu (AJ, WK; GURU hanya miliknya sendiri). Urut nama rombel, lalu nama mapel.
export interface ListPengampuQuery {
  id_semester?: string;
  id_rombel?: string;
  id_guru?: string;
  id_mata_pelajaran?: string;
  page?: number;
  limit?: number;
}

// POST /pengampu (AJ, WK). Kombinasi guru + mapel + rombel + semester unik (409). Rombel wajib milik semester itu (422).
export interface CreatePengampuRequest {
  id_guru: string;
  id_mata_pelajaran: string;
  id_rombel: string;
  id_semester: string;
}
// DELETE /pengampu/:id (AJ, WK). Ditolak 409 bila sudah dipakai jadwal atau nilai: nonaktifkan lewat data baru, bukan hapus.

// ─── Penyiapan tahun ajaran: kurikulum berlaku dan interval predikat (BUG-106; ADM-45, ADM-50) ───────────────────────────────

/** Baris `GET /kurikulum/berlaku`: kurikulum default untuk rombel baru per tahun ajaran, tingkat, dan peminatan. */
export interface KurikulumBerlaku {
  id: string;
  id_tahun_ajaran: string;
  tingkat: string;
  /** Kosong = berlaku untuk semua peminatan di tingkat itu. */
  program_keahlian: ProgramKeahlian | null;
  id_kurikulum: string;
  kode_kurikulum: string | null;
  nama_kurikulum: string | null;
  /** Jumlah seluruh rombel pada tahun ajaran & cakupan tingkat/peminatan ini. */
  rombel_total?: number;
  /** Jumlah rombel yang sudah memakai kurikulum yang sama dengan baris ini. */
  rombel_cocok?: number;
}

/** Pilihan kurikulum (master yayasan) untuk form ADM-45: `GET /kurikulum/berlaku/pilihan`. */
export interface PilihanKurikulum {
  id: string;
  kode: string;
  nama: string;
  jenis_penilaian: 'K13' | 'MERDEKA';
}

// GET /kurikulum/berlaku?id_tahun_ajaran= (AJ, KS, WK).
export interface ListKurikulumBerlakuQuery {
  id_tahun_ajaran?: string;
}

// POST /kurikulum/berlaku (AJ, WK). Kombinasi tahun ajaran + tingkat + peminatan unik (409).
export interface CreateKurikulumBerlakuRequest {
  id_tahun_ajaran: string;
  tingkat: string;
  /** Hanya SMK; kosong = semua peminatan. */
  program_keahlian?: ProgramKeahlian;
  id_kurikulum: string;
  /** Jika true, ikut memperbarui rombel aktif/mendatang yang belum memiliki rapor kurikulum berbeda atau terkunci. */
  terapkan_ke_rombel?: boolean;
}

// PATCH /kurikulum/berlaku/:id (AJ, WK). Hanya kurikulumnya yang bisa diganti; bawaan ikut memperbarui rombel yang aman diubah.
export interface UpdateKurikulumBerlakuRequest {
  id_kurikulum: string;
  terapkan_ke_rombel?: boolean;
}

export const PREDIKAT_LIST = ['A', 'B', 'C', 'D'] as const;

/** Baris `GET /kurikulum/interval-predikat`. */
export interface IntervalPredikat {
  id: string;
  id_semester: string;
  predikat: string;
  nilai_min: number;
  nilai_maks: number;
  keterangan: string | null;
}

// GET /kurikulum/interval-predikat?id_semester= (AJ, WK, KS, GM). Rentang umum (semua mapel dan tingkat), urut nilai tertinggi.
export interface ListIntervalPredikatQuery {
  id_semester: string;
}

export interface ItemIntervalPredikat {
  predikat: string;
  nilai_min: number;
  nilai_maks: number;
  keterangan?: string | null;
}

// PUT /kurikulum/interval-predikat (AJ, WK). Mengganti SELURUH rentang umum semester itu. Rentang bertabrakan = 409.
export interface ReplaceIntervalPredikatRequest {
  id_semester: string;
  items: ItemIntervalPredikat[];
}

// ─── Lingkup Materi dan Tujuan Pembelajaran (BUG-105; ADM-16) ─────────────────────────────────────────────────────────────────

/** Baris `GET /lingkup-materi`. `tingkat` kosong = berlaku untuk semua tingkat mapel itu. */
export interface LingkupMateri {
  id: string;
  id_mata_pelajaran: string;
  kode_lm: string;
  nama_lingkup_materi: string;
  urutan: number;
  tingkat: string | null;
  /** Jumlah TP di bawah LM ini (untuk peringatan hapus). */
  jumlah_tp: number;
}

export interface ListLingkupMateriQuery {
  id_mata_pelajaran: string;
  tingkat?: string;
  page?: number;
  limit?: number;
}

// POST /lingkup-materi (AJ, WK, GM pengampu mapel itu). Kode unik per mapel dan tingkat (409). `urutan` kosong = paling akhir.
export interface CreateLingkupMateriRequest {
  id_mata_pelajaran: string;
  kode_lm: string;
  nama_lingkup_materi: string;
  urutan?: number;
  /** Harus cocok dengan tingkat mapel bila mapel itu bertingkat (422). */
  tingkat?: string;
}

// PATCH /lingkup-materi/:id. Mapel dan tingkat tidak bisa diganti.
export type UpdateLingkupMateriRequest = Partial<Pick<CreateLingkupMateriRequest, 'kode_lm' | 'nama_lingkup_materi' | 'urutan'>>;

/** Baris `GET /tp`. `id_rombel` kosong = TP terpusat untuk semua rombel. `tingkat` dan `fase` diwarisi dari LM, bukan dari klien. */
export interface TujuanPembelajaran {
  id: string;
  id_mata_pelajaran: string;
  id_lingkup_materi: string | null;
  kode_lm: string | null;
  kode_tp: string;
  deskripsi_tp: string;
  urutan: number;
  id_rombel: string | null;
  nama_rombel: string | null;
  tingkat: string | null;
  fase: string | null;
  /** Jumlah nilai (formatif dan sumatif) yang memakai TP ini (untuk peringatan ubah dan hapus). */
  jumlah_nilai: number;
}

export interface ListTpQuery {
  id_mata_pelajaran: string;
  id_lingkup_materi?: string;
  page?: number;
  limit?: number;
}

// POST /tp. LM wajib milik mapel yang sama (422). Kombinasi mapel + tingkat + kode_tp + rombel unik (409).
export interface CreateTpRequest {
  id_mata_pelajaran: string;
  id_lingkup_materi: string;
  kode_tp: string;
  deskripsi_tp: string;
  urutan?: number;
  /** Kosong = TP terpusat. Rombel harus bertingkat sama dengan LM bila LM bertingkat (422). */
  id_rombel?: string | null;
}

// PATCH /tp/:id. Mapel, LM, dan rombel tidak bisa diganti. Mengubah TP yang sudah dinilai mengubah arti nilai lama.
export type UpdateTpRequest = Partial<Pick<CreateTpRequest, 'kode_tp' | 'deskripsi_tp' | 'urutan'>>;

// ─── Konfigurasi Bobot Nilai & KKM (`konfigurasi_bobot_nilai`, ADM-17) ────────────────────────────────────────────

/** Metode hitung nilai akhir Kurikulum Merdeka (CHECK `ck_bobot_metode`). */
export const METODE_NILAI_AKHIR_LIST = ['RATA_LM_SAS', 'BOBOT_LM_SAS'] as const;
export type MetodeNilaiAkhir = (typeof METODE_NILAI_AKHIR_LIST)[number];

/** Sumber TP untuk deskripsi otomatis Kurikulum Merdeka (CHECK `ck_bobot_sumber_deskripsi`). */
export const SUMBER_DESKRIPSI_LIST = ['SUMATIF_TP', 'FORMATIF_TP'] as const;
export type SumberDeskripsi = (typeof SUMBER_DESKRIPSI_LIST)[number];

/** Baris `GET /bobot-nilai`. Semua kolom cakupan null = konfigurasi default jenjang. */
export interface KonfigurasiBobotNilai {
  id: string;
  id_mata_pelajaran: string | null;
  kode_mapel: string | null;
  nama_mapel: string | null;
  id_semester: string | null;
  nama_semester: string | null;
  tingkat: string | null;
  fase: Fase | null;
  program_keahlian: ProgramKeahlian | null;
  bobot_sumatif_lm: number;
  bobot_sumatif_akhir: number;
  kkm: number | null;
  /** Bobot jenis nilai K13, mis. `{ HARIAN: 2, PTS: 1, PAS: 1, PRAKTIK: 1, PRODUK: 1, PROYEK: 1, PORTOFOLIO: 1 }`. */
  bobot_tambahan: Record<string, number>;
  metode_nilai_akhir: MetodeNilaiAkhir;
  sumber_deskripsi: SumberDeskripsi;
  pembulatan: number;
  updated_at: string;
}

// PUT /bobot-nilai (AJ, WK). Jika `id` diisi = ubah konfigurasi itu; jika kosong = buat konfigurasi baru (409 bila cakupan sama sudah ada).
export interface SimpanBobotNilaiRequest {
  id?: string;
  id_mata_pelajaran?: string | null;
  id_semester?: string | null;
  tingkat?: string | null;
  fase?: Fase | null;
  program_keahlian?: ProgramKeahlian | null;
  bobot_sumatif_lm: number;
  bobot_sumatif_akhir: number;
  kkm?: number | null;
  bobot_tambahan?: Record<string, number>;
  metode_nilai_akhir: MetodeNilaiAkhir;
  sumber_deskripsi: SumberDeskripsi;
  pembulatan?: number;
}
