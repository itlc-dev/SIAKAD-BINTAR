// Modul siswa (Yosua). Siswa dan orang tua (F2-03). Tabel per jenjang: siswa, orang_tua, siswa_ortu (`erd.md` §3).

/** Status siswa. SEMENTARA: kolom `siswa.status_siswa` belum punya CHECK di database; daftar ini mengikuti status penempatan. */
/** Agama yang dipakai `siswa.agama` dan `mata_pelajaran.untuk_agama` (huruf besar; dicocokkan persis oleh rapor, BUG-110). */
export const AGAMA_LIST = ['ISLAM', 'KRISTEN', 'KATOLIK', 'HINDU', 'BUDDHA', 'KONGHUCU'] as const;
export type Agama = (typeof AGAMA_LIST)[number];

export const STATUS_SISWA_LIST = ['AKTIF', 'LULUS', 'PINDAH', 'KELUAR'] as const;
export type StatusSiswa = (typeof STATUS_SISWA_LIST)[number];

export const JENIS_KELAMIN_LIST = ['L', 'P'] as const;
export type JenisKelamin = (typeof JENIS_KELAMIN_LIST)[number];

export const HUBUNGAN_ORTU_LIST = ['AYAH', 'IBU', 'WALI'] as const;
export type HubunganOrtu = (typeof HUBUNGAN_ORTU_LIST)[number];

export interface Siswa {
  id: string;
  id_user: string;
  nisn: string | null;
  nis: string;
  nama_lengkap: string;
  nama_panggilan: string | null;
  tempat_lahir: string | null;
  /** `YYYY-MM-DD`. */
  tanggal_lahir: string | null;
  jenis_kelamin: JenisKelamin;
  agama: string | null;
  alamat: string | null;
  /** Kode wilayah tingkat desa/kelurahan (`schema_yayasan.wilayah`). */
  kode_wilayah: string | null;
  no_hp: string | null;
  email: string | null;
  status_siswa: string;
  tahun_masuk: string | null;
  /** Atribut khusus jenjang (mis. SMK). Objek bebas, maksimum 8 KB. */
  atribut_spesifik: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  /**
   * Hanya pada `GET /siswa`: nama rombel siswa pada semester acuan (bawaan semester aktif), null bila belum berrombel (BUG-077).
   * Tidak ada pada detail dan hasil tulis.
   */
  rombel_aktif?: string | null;
}

export interface SiswaOrtuRingkas {
  id_orang_tua: string;
  nama_lengkap: string;
  hubungan: string | null;
  is_wali_utama: boolean;
}

export interface SiswaDetail extends Siswa {
  orang_tua: SiswaOrtuRingkas[];
}

/** Orang tua tanpa NIK. NIK dienkripsi dan dikerjakan di F3-10 (`55_nik.sql`). */
/** Anak yang terhubung ke orang tua (`siswa_ortu`), untuk kolom "Anak" di ADM-09 (BUG-040). Hanya siswa yang belum dihapus. */
export interface OrangTuaAnak {
  id_siswa: string;
  nama_lengkap: string;
  nis: string;
}

export interface OrangTua {
  id: string;
  /** NULL = belum punya akun (akun orang tua dibuat lewat `bulk-generate`, USL-012). */
  id_user: string | null;
  nama_lengkap: string;
  hubungan: string | null;
  pekerjaan: string | null;
  pendidikan_terakhir: string | null;
  no_hp: string | null;
  email: string | null;
  alamat: string | null;
  penghasilan_bulanan: number | null;
  /** Hanya di `GET /orang-tua` (BUG-040). Hubungan (AYAH/IBU/WALI) berlaku untuk semua anak: sumbernya `hubungan` di atas (BUG-034). */
  anak?: OrangTuaAnak[];
  created_at: string;
  updated_at: string;
}

/**
 * PATCH /orang-tua/:id (AJ, TU; USL-025). Hanya kolom yang dikirim yang berubah. NIK tidak diterima (F3-10, `55_nik.sql`),
 * dan `id_user` tidak bisa diubah di sini (akun orang tua dibuat `bulk-generate`, Tahap 2). Tidak ada `DELETE /orang-tua/:id`.
 */
export interface UpdateOrangTuaRequest {
  nama_lengkap?: string;
  hubungan?: HubunganOrtu;
  pekerjaan?: string;
  pendidikan_terakhir?: string;
  no_hp?: string;
  email?: string;
  alamat?: string;
  penghasilan_bulanan?: number;
}

export interface SiswaOrtuInput {
  id_orang_tua: string;
  hubungan?: HubunganOrtu;
  is_wali_utama?: boolean;
}

/**
 * Pola nomor telepon siswa dan orang tua, dipakai backend (DTO) dan frontend (form) agar tidak menyimpang (BUG-038).
 * Karakter: angka, `+`, `-`, spasi; 6-20 karakter; **minimal 6 digit** (tanpa itu `------` dan `++++++` lolos).
 * Telepon rumah ikut sah, jadi bukan pola seluler.
 */
export const POLA_NO_HP = /^(?=(?:\D*\d){6})[0-9+\-\s]{6,20}$/;
export const PESAN_NO_HP = 'No HP hanya boleh angka, +, -, dan spasi, minimal 6 digit';
