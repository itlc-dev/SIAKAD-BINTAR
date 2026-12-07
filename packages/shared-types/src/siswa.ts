// Modul siswa (Yosua). Siswa dan orang tua (F2-03). Tabel per jenjang: siswa, orang_tua, siswa_ortu (`erd.md` §3).
import type { Jenjang } from './tenant';

/** Agama yang dipakai `siswa.agama` dan `mata_pelajaran.untuk_agama` (huruf besar; dicocokkan persis oleh rapor, BUG-110). */
export const AGAMA_LIST = ['ISLAM', 'KRISTEN', 'KATOLIK', 'HINDU', 'BUDDHA', 'KONGHUCU'] as const;
export type Agama = (typeof AGAMA_LIST)[number];

/** Status siswa sesuai CHECK constraint `ck_siswa_status` di database. */
export const STATUS_SISWA_LIST = ['AKTIF', 'LULUS', 'PINDAH', 'KELUAR', 'DIKELUARKAN'] as const;
export type StatusSiswa = (typeof STATUS_SISWA_LIST)[number];

export const LABEL_STATUS_SISWA: Record<StatusSiswa, string> = {
  AKTIF: 'Aktif',
  LULUS: 'Lulus',
  PINDAH: 'Pindah',
  KELUAR: 'Keluar',
  DIKELUARKAN: 'Dikeluarkan',
};

/** Body `PATCH /siswa/:id/status`: ubah status siswa alih-alih menghapus data akademik. */
export interface UbahStatusSiswaRequest {
  status_siswa: StatusSiswa;
  alasan?: string;
}

/** Body `DELETE /siswa/:id`: wajib konfirmasi ganda (ketik ulang NISN atau nama lengkap siswa). */
export interface HapusSiswaRequest {
  konfirmasi: string;
  alasan?: string;
}

/**
 * Validasi konfirmasi ganda penghapusan siswa (sumber tunggal untuk frontend dan backend):
 * teks yang diketik harus sama persis dengan NISN (bila ada) atau nama lengkap siswa (tanpa beda huruf besar/kecil).
 */
export function cocokKonfirmasiHapusSiswa(konfirmasi: string, siswa: { nisn: string | null; nama_lengkap: string }): boolean {
  const teks = konfirmasi.trim();
  if (!teks) return false;
  if (siswa.nisn && teks === siswa.nisn.trim()) return true;
  return teks.toLowerCase() === siswa.nama_lengkap.trim().toLowerCase();
}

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

/** Profil ringkas anak milik akun `ORANG_TUA` yang sedang login (`GET /orang-tua/anak`, ROLE-02). */
export interface AnakOrangTua {
  id_siswa: string;
  nis: string;
  nisn: string | null;
  nama_lengkap: string;
  status_siswa: string;
  nama_rombel: string | null;
  tingkat: number | null;
  hubungan: string | null;
  is_wali_utama: boolean;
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
  /** Penanda apakah NIK terenkripsi (`nik_enc`) sudah tersimpan; nilai NIK asli tidak pernah dikirim di daftar (F3-10). */
  ada_nik?: boolean;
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

/** Body `PUT /orang-tua/:id/nik` (F3-10). Terpisah dari `PATCH /orang-tua/:id` agar NIK hanya dikirim lewat jalur terenkripsi khusus. */
export interface SimpanNikOrangTuaRequest {
  nik: string;
}

export interface SimpanNikOrangTuaResult {
  id: string;
  ada_nik: boolean;
  nik_tersamar: string;
}

export interface BacaNikOrangTuaResult {
  id: string;
  nik: string | null;
}

/**
 * Pola nomor telepon siswa dan orang tua, dipakai backend (DTO) dan frontend (form) agar tidak menyimpang (BUG-038).
 * Karakter: angka, `+`, `-`, spasi; 6-20 karakter; **minimal 6 digit** (tanpa itu `------` dan `++++++` lolos).
 * Telepon rumah ikut sah, jadi bukan pola seluler.
 */
export const POLA_NO_HP = /^(?=(?:\D*\d){6})[0-9+\-\s]{6,20}$/;
export const PESAN_NO_HP = 'No HP hanya boleh angka, +, -, dan spasi, minimal 6 digit';

/**
 * Parameter minimal dan batas wajar usia masuk sekolah per jenjang terhadap 1 Juli tahun masuk (BUG-076 / K-07).
 * Sumber tunggal untuk form frontend dan backend (`SiswaService`); angka yang sama ditegakkan di `70_import.sql`.
 */
export interface BatasUsiaJenjang {
  /** Usia minimal dalam bulan pada 1 Juli tahun acuan (SD: 66 bulan = 5 tahun 6 bulan). */
  minBulan: number;
  /** Usia maksimal wajar dalam tahun penuh pada 1 Juli tahun acuan. */
  maksTahun: number;
  /** Rentang terbaca manusia untuk pesan galat. */
  label: string;
}

export const BATAS_USIA_JENJANG: Record<Jenjang, BatasUsiaJenjang> = {
  SD: { minBulan: 66, maksTahun: 12, label: '5,5–12 tahun' },
  SMP: { minBulan: 132, maksTahun: 15, label: '11–15 tahun' },
  MTS: { minBulan: 132, maksTahun: 15, label: '11–15 tahun' },
  SMA: { minBulan: 168, maksTahun: 21, label: '14–21 tahun' },
  SMKTR: { minBulan: 168, maksTahun: 21, label: '14–21 tahun' },
  SMKBM: { minBulan: 168, maksTahun: 21, label: '14–21 tahun' },
  DEMO: { minBulan: 168, maksTahun: 21, label: '14–21 tahun' },
};

/**
 * Validasi usia siswa terhadap 1 Juli tahun masuk (atau 1 Juli tahun berjalan bila `tahunMasuk` kosong).
 * Mengembalikan pesan galat untuk `tanggal_lahir`, atau `null` bila wajar.
 */
export function validasiUsiaSiswa(
  tanggalLahirIso: string,
  jenjang: Jenjang,
  tahunMasuk?: string | null,
  hariIso?: string,
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalLahirIso)) return null;
  const tahunLahir = Number(tanggalLahirIso.slice(0, 4));
  const tahunSekarang = hariIso && /^\d{4}/.test(hariIso) ? Number(hariIso.slice(0, 4)) : new Date().getFullYear();
  const pakaiTahunMasuk = Boolean(tahunMasuk && /^\d{4}$/.test(tahunMasuk));
  const tahunAcuan = pakaiTahunMasuk ? Number(tahunMasuk) : tahunSekarang;

  if (pakaiTahunMasuk && tahunAcuan < tahunLahir) {
    return `Tanggal lahir tidak boleh sesudah tahun masuk (${tahunAcuan})`;
  }

  const batas = BATAS_USIA_JENJANG[jenjang];
  const totalBulanTermuda = tahunAcuan * 12 + 6 - batas.minBulan;
  const tahunTermuda = Math.floor(totalBulanTermuda / 12);
  const bulanTermuda = (totalBulanTermuda % 12) + 1;
  const batasTermuda = `${String(tahunTermuda).padStart(4, '0')}-${String(bulanTermuda).padStart(2, '0')}-01`;
  const batasTertua = `${String(tahunAcuan - batas.maksTahun).padStart(4, '0')}-07-01`;

  const acuan = pakaiTahunMasuk ? `1 Juli ${tahunAcuan} (tahun masuk)` : `1 Juli ${tahunAcuan}`;
  if (tanggalLahirIso > batasTermuda) {
    return `Usia siswa terlalu muda untuk jenjang ${jenjang} pada ${acuan} (wajar ${batas.label})`;
  }
  if (tanggalLahirIso < batasTertua) {
    const saran = pakaiTahunMasuk ? '' : '; isi tahun masuk jika siswa kelas atas';
    return `Usia siswa melampaui batas wajar jenjang ${jenjang} pada ${acuan} (wajar ${batas.label}${saran})`;
  }
  return null;
}

// ─── Mutasi Siswa (F3-16, ADM-49; tabel `mutasi_siswa`, D23) ────────────────────────────────────

/** Jenis mutasi siswa sesuai CHECK `ck_mutasi_jenis` di `05_constraints.sql`. */
export const JENIS_MUTASI_LIST = ['MASUK', 'KELUAR'] as const;
export type JenisMutasi = (typeof JENIS_MUTASI_LIST)[number];

/**
 * Status tujuan `siswa.status_siswa` dan `penempatan_siswa.status` saat mutasi `KELUAR`.
 * `PINDAH` = pindah ke sekolah lain (bawaan bila `sekolah_asal_tujuan` diisi);
 * `KELUAR` = berhenti / mengundurkan diri / DO.
 */
export const STATUS_MUTASI_KELUAR_LIST = ['PINDAH', 'KELUAR'] as const;
export type StatusMutasiKeluar = (typeof STATUS_MUTASI_KELUAR_LIST)[number];

/** Ringkasan data siswa yang disertakan pada respons mutasi siswa. */
export interface MutasiSiswaRingkas {
  id: string;
  nisn: string | null;
  nis: string;
  nama_lengkap: string;
  jenis_kelamin: JenisKelamin;
  status_siswa: string;
}

/** Ringkasan semester & tahun ajaran pada respons mutasi siswa. */
export interface MutasiSemesterRingkas {
  id: string;
  nama: string;
  semester_ke: number;
  id_tahun_ajaran: string;
  kode_tahun_ajaran: string;
  nama_tahun_ajaran: string;
}

/** Satu catatan riwayat mutasi siswa (`GET /siswa/mutasi`, `GET /siswa/mutasi/:id`, `POST /siswa/mutasi`, `PATCH /siswa/mutasi/:id`). */
export interface MutasiSiswa {
  id: string;
  id_siswa: string;
  id_semester: string | null;
  jenis: JenisMutasi;
  /** Tanggal efektif mutasi (`YYYY-MM-DD`). */
  tanggal: string;
  sekolah_asal_tujuan: string | null;
  alasan: string | null;
  no_surat: string | null;
  created_at: string;
  updated_at: string;
  siswa: MutasiSiswaRingkas;
  semester: MutasiSemesterRingkas | null;
}

/** Query filter `GET /siswa/mutasi`. */
export interface ListMutasiSiswaQuery {
  jenis?: JenisMutasi;
  id_semester?: string;
  id_tahun_ajaran?: string;
  id_siswa?: string;
  /** Tanggal awal `YYYY-MM-DD` (inklusif). */
  tanggal_dari?: string;
  /** Tanggal akhir `YYYY-MM-DD` (inklusif). */
  tanggal_sampai?: string;
  /** Pencarian bebas: nama siswa, awalan NISN/NIS, no_surat, atau sekolah_asal_tujuan. */
  q?: string;
  page?: number;
  limit?: number;
}

/** Biodata siswa baru saat mencatat mutasi `MASUK` sekaligus mendaftarkan siswa dalam satu transaksi. */
export interface CreateSiswaMutasiMasukInput {
  nisn: string;
  nis: string;
  nama_lengkap: string;
  nama_panggilan?: string;
  tempat_lahir?: string;
  /** `YYYY-MM-DD`. */
  tanggal_lahir: string;
  jenis_kelamin: JenisKelamin;
  agama?: string;
  alamat?: string;
  kode_wilayah?: string;
  no_hp?: string;
  email?: string;
  tahun_masuk?: string;
  atribut_spesifik?: Record<string, unknown>;
}

/**
 * Payload `POST /siswa/mutasi` (AJ, TU).
 * - `KELUAR`: wajib `id_siswa` (berstatus `AKTIF`). Memperbarui `siswa.status_siswa` dan menutup penempatan `AKTIF`
 *   dengan `status_keluar` (`PINDAH` bila `sekolah_asal_tujuan` diisi, selain itu `KELUAR`).
 * - `MASUK`: isi salah satu dari `id_siswa` (siswa sudah terdaftar; bila `PINDAH`/`KELUAR` diaktifkan kembali)
 *   atau `siswa_baru` (membuat akun + data siswa baru berstatus `AKTIF` dalam transaksi yang sama).
 */
export interface CreateMutasiSiswaRequest {
  jenis: JenisMutasi;
  id_siswa?: string;
  siswa_baru?: CreateSiswaMutasiMasukInput;
  /** Opsional: bila tidak dikirim, otomatis memakai semester aktif saat ini (atau `null` bila belum ada). */
  id_semester?: string | null;
  /** Tanggal efektif mutasi (`YYYY-MM-DD`). */
  tanggal: string;
  sekolah_asal_tujuan?: string | null;
  alasan?: string | null;
  no_surat?: string | null;
  /** Khusus `KELUAR`: status akhir siswa & penempatan (`PINDAH` | `KELUAR`). */
  status_keluar?: StatusMutasiKeluar;
}

/** Payload `PATCH /siswa/mutasi/:id` (AJ, TU). Hanya mengubah metadata; `jenis` dan `id_siswa` tetap. */
export interface UpdateMutasiSiswaRequest {
  id_semester?: string | null;
  /** `YYYY-MM-DD`. */
  tanggal?: string;
  sekolah_asal_tujuan?: string | null;
  alasan?: string | null;
  no_surat?: string | null;
}

/** Respons `DELETE /siswa/mutasi/:id` (AJ, TU). */
export interface HapusMutasiSiswaResult {
  id: string;
  id_siswa: string;
  /** `true` bila pembatalan mutasi `KELUAR` mengembalikan `siswa.status_siswa` ke `AKTIF`. */
  status_siswa_dipulihkan: boolean;
}
