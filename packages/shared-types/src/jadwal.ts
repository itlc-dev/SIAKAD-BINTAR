/**
 * Kontrak modul `jadwal` (F4-08 MVP, sprint Putaran 2). Sumber: API_AND_DB_LOGIC.md §1.2 baris "Jadwal Pelajaran", §3.3;
 * erd.md §3.12 (`slot_jam`, `jadwal_pelajaran`); database/sql/jenjang/15_jadwal.sql (`sp_simpan_jadwal`).
 * Jam di JSON selalu `HH:mm` 24 jam (GAP-31).
 */

/** 1 = Senin ... 6 = Sabtu. Sama dengan slot_jam.hari. */
export const HARI_LIST = [1, 2, 3, 4, 5, 6] as const;
export type Hari = (typeof HARI_LIST)[number];
export const HARI_NAMA: Record<Hari, string> = { 1: 'Senin', 2: 'Selasa', 3: 'Rabu', 4: 'Kamis', 5: 'Jumat', 6: 'Sabtu' };

export const JENIS_SLOT_LIST = ['PELAJARAN', 'ISTIRAHAT'] as const;
export type JenisSlot = (typeof JENIS_SLOT_LIST)[number];

export const STATUS_PENEMPATAN_LIST = ['BELUM', 'DRAFT', 'DIUMUMKAN'] as const;
export type StatusPenempatan = (typeof STATUS_PENEMPATAN_LIST)[number];

export const STRATEGI_PENEMPATAN_LIST = ['CAMPUR', 'BERURUTAN'] as const;
export type StrategiPenempatan = (typeof STRATEGI_PENEMPATAN_LIST)[number];

/** Pola jam `HH:mm` (00:00 s.d. 23:59). Dipakai DTO backend dan form frontend. */
export const POLA_JAM = /^([01]\d|2[0-3]):[0-5]\d$/;

// ─── Slot jam (bel sekolah, ADM-40) ─────────────────────────────────────────────────────────────

export interface SlotJam {
  id: string;
  /** Jam bel per semester (BUG-098): slot milik satu semester, disalin saat semester baru dibuat. */
  id_semester: string;
  hari: Hari;
  jam_ke: number;
  /** `HH:mm` */
  jam_mulai: string;
  /** `HH:mm` */
  jam_selesai: string;
  jenis: JenisSlot;
  /** Jumlah jadwal pelajaran yang memakai slot ini. Slot terpakai tidak bisa dihapus (409). */
  dipakai: number;
}

// GET /jadwal/slot-jam (ALL). Urut hari, jam_ke. `id_semester` bawaan semester aktif.
export interface ListSlotJamQuery {
  id_semester?: string;
  hari?: Hari;
}

// POST /jadwal/slot-jam (AJ, WK). Rentang bertumpuk pada hari yang sama = 409; (hari, jam_ke) ganda = 409. `id_semester` bawaan semester aktif.
export interface CreateSlotJamRequest {
  id_semester?: string;
  hari: Hari;
  jam_ke: number;
  jam_mulai: string;
  jam_selesai: string;
  jenis: JenisSlot;
}

// PATCH /jadwal/slot-jam/:id (AJ, WK). Hari tidak bisa dipindah.
export type UpdateSlotJamRequest = Partial<Omit<CreateSlotJamRequest, 'hari'>>;

// ─── Jadwal pelajaran (ADM-41) ──────────────────────────────────────────────────────────────────

/** Satu sel grid. Nama ikut dikirim supaya grid tidak memanggil endpoint lain (GAP-06). */
export interface JadwalPelajaran {
  id: string;
  id_semester: string;
  id_pengampu: string;
  id_guru: string;
  id_rombel: string;
  id_slot_jam: string;
  id_ruangan: string | null;
  hari: Hari;
  jam_ke: number;
  jam_mulai: string;
  jam_selesai: string;
  kode_mapel: string;
  nama_mapel: string;
  nama_guru: string;
  nama_rombel: string;
  /** null = "Ruang belum ditentukan" (rombel tanpa ruang induk). */
  nama_ruangan: string | null;
}

// GET /jadwal/pelajaran (AJ, WK, KS). Tepat satu dari id_rombel, id_guru, id_ruangan wajib. id_semester kosong = semester aktif.
export interface ListJadwalPelajaranQuery {
  id_semester?: string;
  id_rombel?: string;
  id_guru?: string;
  id_ruangan?: string;
}

// POST /jadwal/pelajaran (AJ, WK) lewat sp_simpan_jadwal. id_ruangan kosong = ruang induk rombel.
// Bentrok guru/rombel/ruang = 409 dengan pesan yang menyebut pelajaran yang sudah menempati jam itu.
export interface CreateJadwalPelajaranRequest {
  id_pengampu: string;
  id_slot_jam: string;
  id_ruangan?: string;
}

// PATCH /jadwal/pelajaran/:id (AJ, WK). Pengampu tidak bisa diganti (hapus lalu buat).
// id_ruangan tidak dikirim = ruang tetap; null = kosongkan ruang (BUG-036/037).
export interface UpdateJadwalPelajaranRequest {
  id_slot_jam?: string;
  id_ruangan?: string | null;
}

// ─── Jadwal saya (ADM-44, SO-10) ────────────────────────────────────────────────────────────────

// GET /jadwal/saya (SIS, ORT, GM, WLK). SIS: rombel penempatan AKTIF. ORT: id_siswa anak wajib. GM/WLK: jadwal mengajarnya.
export interface JadwalSayaQuery {
  id_semester?: string;
  hari?: Hari;
  /** Wajib untuk ORANG_TUA; diabaikan untuk role lain. */
  id_siswa?: string;
}

export interface JadwalSaya {
  id_semester: string;
  nama_semester: string;
  /** Diisi untuk siswa/orang tua: rombel penempatan AKTIF pada semester itu. null = belum berrombel. */
  rombel: { id: string; nama_rombel: string } | null;
  /** Diisi untuk GM/WLK: id guru user di jenjang ini. null untuk siswa/orang tua. */
  id_guru: string | null;
  /** GM/WLK: rombel semester itu yang diwalikan user (GAP-05, dipakai ADM-25 dan ADM-44). Kosong untuk siswa/orang tua. */
  rombel_wali: { id: string; nama_rombel: string }[];
  /** Slot seluruh hari (termasuk istirahat) supaya klien bisa menggambar grid atau daftar. */
  slot: SlotJam[];
  jadwal: JadwalPelajaran[];
  /** Belum dipakai: diisi setelah modul ujian (Putaran 5). */
  info_ujian: null;
}

/** `POST /jadwal/salin` (AJ, WK; BUG-082). */
export interface SalinJadwalRequest {
  id_semester_asal: string;
  id_semester_tujuan: string;
}

export interface SalinJadwalHasil {
  /** Rombel tujuan yang dipadankan dengan rombel asal, dan jumlah baris jadwal yang tersalin. */
  rombel: number;
  jadwal: number;
}

// ─── Susun ulang, tukar, dan salin (ACC-4: BUG-096, BUG-097, BUG-098) ───────────────────────────────────────────

/** Satu baris susunan hari. `id` ada = jam lama dipertahankan (id tetap, jadwal dan presensinya ikut berpindah); tanpa `id` = jam baru. */
export interface SlotSusunan {
  id?: string;
  jam_ke: number;
  jam_mulai: string;
  jam_selesai: string;
  jenis: JenisSlot;
}

// PUT /jadwal/slot-jam/susunan (AJ, WK). Menyimpan seluruh susunan jam bel satu hari secara atomik. Jam yang tidak disebut dibuang
// (409 bila masih dipakai jadwal atau presensi). Mengembalikan susunan hari itu, urut jam_ke.
export interface SimpanSusunanHariRequest {
  id_semester?: string;
  hari: Hari;
  slot: SlotSusunan[];
}

// POST /jadwal/pelajaran/tukar (AJ, WK). Menukar jam dua jadwal pelajaran dalam satu transaksi; bentrok guru, rombel, ruang = 409.
export interface TukarJadwalRequest {
  id_a: string;
  id_b: string;
}

// POST /jadwal/slot-jam/salin-semester (AJ, WK). Menyalin jam bel dari satu semester ke semester lain (hanya yang belum ada).
export interface SalinSlotJamRequest {
  id_semester_asal: string;
  id_semester_tujuan: string;
}

export interface SalinSlotJamHasil {
  slot: number;
}
