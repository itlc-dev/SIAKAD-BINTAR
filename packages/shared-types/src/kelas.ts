// Modul kelas (Yosua). Tahun ajaran, semester, kelas, rombel, dan penempatan siswa (F2-06).
// Tabel per jenjang: tahun_ajaran, semester, kelas, rombel, penempatan_siswa (`erd.md` §3, D10).
import type { JenisKelamin } from './siswa';
import type { Jenjang } from './tenant';

/** Tingkat yang sah per jenjang. Disimpan sebagai teks angka (`kelas.tingkat`). */
export const TINGKAT_JENJANG: Record<Jenjang, readonly string[]> = {
  SD: ['1', '2', '3', '4', '5', '6'],
  SMP: ['7', '8', '9'],
  MTS: ['7', '8', '9'],
  SMA: ['10', '11', '12'],
  SMKTR: ['10', '11', '12'],
  SMKBM: ['10', '11', '12'],
  DEMO: ['10', '11', '12'],
};

/**
 * `program_keahlian` = peminatan (kompetensi keahlian) di dalam satu unit SMK, mis. TKR, TSM, TRO (nama kelas Dapodik
 * "KELAS XI TKR 1"). Sejak SMK dipecah menjadi SMKTR dan SMKBM, nilai TR/BM tidak dipakai lagi: bidangnya sudah ditentukan unit.
 * Kode bebas per sekolah (huruf besar atau angka, 2-20 karakter) karena daftar peminatan datang dari sekolah.
 */
export const POLA_PEMINATAN = /^[A-Z0-9]{2,20}$/;
export type ProgramKeahlian = string;

export const FASE_LIST = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export type Fase = (typeof FASE_LIST)[number];

/** Fase Kurikulum Merdeka menurut tingkat (A: 1-2, B: 3-4, C: 5-6, D: 7-9, E: 10, F: 11-12). */
export function faseUntukTingkat(tingkat: string): Fase | null {
  const t = Number(tingkat);
  if (!Number.isInteger(t)) return null;
  if (t <= 2) return 'A';
  if (t <= 4) return 'B';
  if (t <= 6) return 'C';
  if (t <= 9) return 'D';
  if (t === 10) return 'E';
  return t <= 12 ? 'F' : null;
}

export interface TahunAjaran {
  id: string;
  kode: string;
  nama: string;
  tgl_mulai: string;
  tgl_selesai: string;
  is_active: boolean;
  created_at: string;
}

/** Format baku kode tahun ajaran: `XXXX/XXXX` (mis. `2026/2027`). */
export const POLA_KODE_TAHUN_AJARAN = /^\d{4}\/\d{4}$/;

const BULAN_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
] as const;

function tanggalIndonesiaIso(iso?: string | null): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return '';
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
  const bulan = BULAN_ID[mo - 1];
  return bulan ? `${d} ${bulan} ${y}` : '';
}

/**
 * Validasi kode tahun ajaran (`XXXX/XXXX`, tahun kedua = tahun pertama + 1, rentang wajar 1990–2100).
 * Mengembalikan pesan galat atau `null` bila sah.
 */
export function validasiKodeTahunAjaran(kode: string): string | null {
  const k = kode.trim();
  if (!POLA_KODE_TAHUN_AJARAN.test(k)) {
    return 'Format kode tahun ajaran harus XXXX/XXXX (mis. 2026/2027)';
  }
  const awal = Number(k.slice(0, 4));
  const akhir = Number(k.slice(5, 9));
  if (awal < 1990 || awal > 2100) {
    return 'Tahun awal harus berada di antara 1990 dan 2100';
  }
  if (akhir !== awal + 1) {
    return `Tahun kedua harus ${awal + 1} (${awal}/${awal + 1})`;
  }
  return null;
}

/**
 * Template nama tahun ajaran otomatis mengikuti kode dan rentang tanggal input user:
 * `Tahun Ajaran 2026/2027 (13 Juli 2026 - 19 Juni 2027)`.
 */
export function formatNamaTahunAjaran(kode: string, tglMulai?: string | null, tglSelesai?: string | null): string {
  const k = kode.trim();
  if (!k) return '';
  const mulai = tanggalIndonesiaIso(tglMulai);
  const selesai = tanggalIndonesiaIso(tglSelesai);
  if (mulai && selesai) return `Tahun Ajaran ${k} (${mulai} - ${selesai})`;
  return `Tahun Ajaran ${k}`;
}

export interface Semester {
  id: string;
  id_tahun_ajaran: string;
  /** Kode tahun ajaran induk ("2026/2027"), supaya dropdown semester tidak ambigu (BUG-064, BUG-100). */
  kode_tahun_ajaran: string;
  semester_ke: 1 | 2;
  nama: string;
  tgl_mulai: string;
  tgl_selesai: string;
  is_active: boolean;
  created_at: string;
}

/** Nama baku semester dari `semester_ke`: "Semester Ganjil" atau "Semester Genap". */
export function namaSemester(semesterKe: number): 'Semester Ganjil' | 'Semester Genap' {
  return semesterKe === 1 ? 'Semester Ganjil' : 'Semester Genap';
}

/** Label semester untuk semua dropdown dan daftar: "2026/2027 · Semester Ganjil" (BUG-064, BUG-100). */
export function labelSemester(s: { kode_tahun_ajaran?: string | null; semester_ke: number }): string {
  const nama = namaSemester(s.semester_ke);
  return s.kode_tahun_ajaran ? `${s.kode_tahun_ajaran} · ${nama}` : nama;
}

export interface Kelas {
  id: string;
  id_ruangan: string | null;
  nama_kelas: string;
  tingkat: string;
  fase: string | null;
  /** Peminatan (kompetensi keahlian), hanya unit SMK (SMKTR, SMKBM). NULL di jenjang lain. */
  program_keahlian: string | null;
  kapasitas: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Template akhiran/paralel nama rombel per jenjang (ADM-12), mis. `A`, `B`, `1`, `Unggulan`. */
export interface TemplateKelas {
  id: string;
  nama_template: string;
  urutan: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Opsi penempatan urutan template rombel: paling atas, paling bawah, atau tukar dengan urutan yang sudah ada. */
export const POSISI_TEMPLATE_KELAS_LIST = ['ATAS', 'BAWAH', 'TUKAR'] as const;
export type PosisiTemplateKelas = (typeof POSISI_TEMPLATE_KELAS_LIST)[number];

/**
 * Membentuk nama kelas dari tingkat, akhiran template, dan peminatan (khusus SMK):
 * - Non-SMK: `Kelas 7 A`, `Kelas 1 Unggulan`
 * - SMK: `Kelas 10 TKR 1`, `Kelas 11 AKL A`
 */
export function formatNamaKelas(tingkat: string, namaTemplate: string, programKeahlian?: string | null): string {
  const t = tingkat.trim();
  const suf = namaTemplate.trim();
  const prog = programKeahlian?.trim().toUpperCase() || '';
  if (!t || !suf) return '';
  return prog ? `Kelas ${t} ${prog} ${suf}` : `Kelas ${t} ${suf}`;
}

/**
 * Membentuk nama rombel dari tingkat, akhiran template, dan peminatan (khusus SMK):
 * - Non-SMK: `7-A`, `1-Unggulan`
 * - SMK: `10-TKR-1`, `11-AKL-A`
 * Konsisten dengan seed `10_akademik.sql` dan kenaikan otomatis `24_kenaikan.sql` (`^\d+`).
 */
export function formatNamaRombel(tingkat: string, namaTemplate: string, programKeahlian?: string | null): string {
  const t = tingkat.trim();
  const suf = namaTemplate.trim();
  const prog = programKeahlian?.trim().toUpperCase() || '';
  if (!t || !suf) return '';
  return prog ? `${t}-${prog}-${suf}` : `${t}-${suf}`;
}

export interface Rombel {
  id: string;
  id_kelas: string;
  id_semester: string;
  id_wali_kelas: string | null;
  /**
   * Akun sekretaris kelas (KEP-25): mengisi absensi harian rombel ini. POST/PATCH `/rombel` menerima kolom ini (AJ); null pada PATCH =
   * lepas. Role SEKRETARIS_KELAS diberikan otomatis saat ditautkan dan dicabut bila akun tidak lagi menyekretarisi rombel mana pun.
   */
  id_user_sekretaris: string | null;
  id_ruangan: string | null;
  /** Diisi trigger dari `kurikulum_berlaku` saat rombel dibuat (D10). */
  id_kurikulum: string | null;
  nama_rombel: string;
  jumlah_siswa: number;
  is_active: boolean;
  nama_kelas: string;
  tingkat: string;
  created_at: string;
  updated_at: string;
}

// GET /rombel/kandidat-sekretaris (AJ). Akun aktif ber-akses jenjang ini yang boleh ditautkan sebagai sekretaris kelas: akun khusus
// tanpa role lain selain SEKRETARIS_KELAS (akun guru, staf, siswa, atau orang tua tidak muncul). Urut nama.
export interface KandidatSekretaris {
  id: string;
  username: string;
  nama_lengkap: string;
  /** id rombel semester aktif yang sudah memakai akun ini; null = belum dipakai. */
  id_rombel_aktif: string | null;
}

export interface PenempatanInput {
  id_siswa: string;
  nomor_urut?: number;
}

/** Status baris `penempatan_siswa` (CHECK `ck_penempatan_status`). `PUT /rombel/:id/siswa` hanya mengganti yang `AKTIF`. */
export const STATUS_PENEMPATAN_SISWA_LIST = ['AKTIF', 'SELESAI', 'PINDAH', 'KELUAR'] as const;
export type StatusPenempatanSiswa = (typeof STATUS_PENEMPATAN_SISWA_LIST)[number];

/**
 * Satu anggota rombel dari `GET /rombel/:id/siswa` (USL-025). Bawaan hanya penempatan `AKTIF`, urut `nomor_urut`
 * (kosong di akhir) lalu nama. Daftar ini yang dipakai sebagai isi awal "Ubah anggota" sebelum `PUT /rombel/:id/siswa`.
 */
export interface AnggotaRombel {
  id_penempatan: string;
  id_siswa: string;
  nisn: string | null;
  nis: string;
  nama_lengkap: string;
  jenis_kelamin: JenisKelamin;
  status_siswa: string;
  nomor_urut: number | null;
  status_penempatan: StatusPenempatanSiswa;
}

/** Hasil `PUT /rombel/:id/siswa`. */
export interface HasilPenempatan {
  id_rombel: string;
  jumlah_siswa: number;
  ditambah: number;
  diubah: number;
  dikeluarkan: number;
}

/** Daftar periksa kesiapan Naik Semester (K-14: BUG-053, BUG-112, BUG-114, PRM-16). */
export interface KesiapanNaikSemester {
  semester_aktif: Semester | null;
  semester_berikutnya: Semester | null;
  siswa_aktif_berrombel: number;
  rapor_disetujui: number;
  rapor_belum_selesai: number;
  kurikulum_siap: boolean;
  interval_predikat_siap: boolean;
  rombel_tujuan: number;
  jadwal_tujuan: number;
  siap: boolean;
  alasan_belum_siap: string[];
}

/** Payload `POST /semester/naik` (konfirmasi tingkat tinggi, PRM-16 / BUG-112). */
export interface NaikSemesterInput {
  id_semester_tujuan: string;
  /** Harus persis sama dengan `labelSemester(semester_berikutnya)`, mis. `2026/2027 · Semester Genap`. */
  konfirmasi_nama: string;
  /** Kata sandi akun aktor saat ini (diverifikasi server sebelum perpindahan satu arah dijalankan). */
  kata_sandi: string;
}

/** Hasil `POST /semester/naik`. */
export interface HasilNaikSemester {
  id_semester_lama: string | null;
  id_semester_baru: string;
  semester: Semester;
  /** Rekap pemindahan siswa dari `sp_kenaikan_otomatis`, mis. `{ DIPINDAH: 280 }` atau `{ DIPINDAH: 230, LULUS: 50 }`. */
  kenaikan: Record<string, number>;
}

/** Ringkasan semester aktif tanpa PII untuk badge header AppShell (`GET /semester/aktif`, AUD-01). */
export interface SemesterAktifRingkas {
  id: string;
  id_tahun_ajaran: string;
  kode_tahun_ajaran: string;
  semester_ke: 1 | 2;
  nama: string;
  tgl_mulai: string;
  tgl_selesai: string;
}

export type ArahAktivasiAkademik = 'AWAL' | 'MAJU' | 'MUNDUR' | 'TETAP';

/** Dampak perpindahan tahun ajaran/semester sebelum konfirmasi (`GET /tahun-ajaran/:id/pratinjau-aktifkan`, BUG-01 / AUD-02). */
export interface PratinjauAktivasiTahunAjaran {
  arah: ArahAktivasiAkademik;
  butuh_konfirmasi: boolean;
  ta_aktif: { id: string; kode: string; nama: string } | null;
  ta_target: { id: string; kode: string; nama: string };
  sem_aktif: { id: string; semester_ke: 1 | 2; nama: string; kode_tahun_ajaran: string } | null;
  sem_target: { id: string; semester_ke: 1 | 2; nama: string; kode_tahun_ajaran: string } | null;
  rapor_belum_disetujui: number;
  siswa_aktif_di_sem_lama: number;
  siswa_di_sem_target: number;
  periode_ujian_akan_nonaktif: number;
  kurikulum_target_siap: boolean;
}

export interface AktifkanTahunAjaranInput {
  id_semester?: string;
  kata_sandi?: string;
  alasan?: string;
}

export interface AktifkanSemesterInput {
  kata_sandi?: string;
  alasan?: string;
}

export interface UpdateTahunAjaranInput {
  nama?: string;
  tgl_mulai?: string;
  tgl_selesai?: string;
}

export interface UpdateSemesterInput {
  nama?: string;
  tgl_mulai?: string;
  tgl_selesai?: string;
}

/** Entitas yang dapat diimpor dari tahun ajaran sebelumnya (`POST /tahun-ajaran/:id/import`, FITUR-01 / AUD-06). */
export const ENTITAS_IMPORT_TA_LIST = [
  'semester',
  'kurikulum_berlaku',
  'interval_predikat',
  'bobot_nilai',
  'slot_jam',
  'rombel',
  'pengampu',
  'jadwal',
] as const;
export type EntitasImportTa = (typeof ENTITAS_IMPORT_TA_LIST)[number];

export interface ImportTahunAjaranInput {
  id_tahun_ajaran_asal: string;
  id_semester_asal?: string;
  id_semester_tujuan?: string;
  entitas: EntitasImportTa[];
  dry_run?: boolean;
}

export interface RingkasanEntitasImportTa {
  entitas: EntitasImportTa;
  label: string;
  tersalin: number;
  dilewati: number;
  catatan?: string;
}

export interface HasilImportTahunAjaran {
  dry_run: boolean;
  id_tahun_ajaran_asal: string;
  id_tahun_ajaran_tujuan: string;
  id_semester_asal: string | null;
  id_semester_tujuan: string | null;
  ringkasan: RingkasanEntitasImportTa[];
  total_tersalin: number;
  total_dilewati: number;
}
