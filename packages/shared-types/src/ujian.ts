import type { StrategiPenempatan } from './jadwal';

/**
 * Kontrak modul `ujian` bagian kartu ujian (sprint MVP Putaran 5, F4-07 bagian kartu).
 * Sumber: API_AND_DB_LOGIC.md §1.2 baris Ujian (`/ujian/kartu/status`, `/ujian/kartu/cetak`), §3.1 tabel transisi kartu;
 * SQL 10_kasir_kartu.sql (fn_evaluasi_kartu, fn_tunggakan_spp) dan 15_jadwal.sql (penempatan peserta).
 */

/** `hak_akses_kartu_ujian.status_akses` (§3.1). */
export const STATUS_AKSES_KARTU_LIST = ['REGULAR_UNLOCKED', 'TEMPORARY_OVERRIDE', 'EXPIRED_OVERRIDE', 'BLOCKED'] as const;
export type StatusAksesKartu = (typeof STATUS_AKSES_KARTU_LIST)[number];

/** `hak_akses_kartu_ujian.jenis_desain_kartu`. NONE = kartu tidak boleh dicetak (403). */
export const DESAIN_KARTU_LIST = ['KARTU_REGULER', 'KARTU_SEMENTARA', 'NONE'] as const;
export type DesainKartu = (typeof DESAIN_KARTU_LIST)[number];

export interface PeriodeUjianRingkas {
  id: string;
  jenis_ujian: string;
  tgl_mulai: string;
  tgl_selesai: string;
  status_penempatan: string;
  /** Kode tahun ajaran dari relasi semester ("2026/2027"); kartu mencetaknya tanpa menebak dari tanggal (BUG-064). */
  tahun_ajaran?: string;
}

// GET /ujian/kartu/status?id_siswa=&id_periode_ujian= (KSR, BND, AJ, SIS, ORT). Selalu lewat fn_evaluasi_kartu.
// id_periode_ujian kosong = periode aktif. SIS: dirinya; ORT: anak (id_siswa wajib).
export interface StatusKartu {
  id_siswa: string;
  periode: PeriodeUjianRingkas;
  status_akses: StatusAksesKartu;
  jenis_desain_kartu: DesainKartu;
  batas_waktu_sementara: string | null;
  /** Sisa tagihan SPP jatuh tempo sampai tgl_mulai periode (fn_tunggakan_spp). */
  tunggakan: number;
  /** Berapa kali dispensasi diberikan pada periode ini (0 = belum pernah). Dispensasi ke-N = `kali_pengajuan_override`. */
  kali_pengajuan_override: number;
  /** Maksimum hari dispensasi (`unit_jenjang.atribut_spesifik.maks_hari_dispensasi`); null bila belum dikonfigurasi. */
  maks_hari_dispensasi: number | null;
}

// ── Dispensasi kartu ujian (KSR-03) dan riwayatnya (KSR-09) ──────────────────────────────────────────────────────

/** Pilihan lama dispensasi di KSR-03: 1 sampai 7 hari (keputusan tim 2026-11-19). Dispensasi yang habis diperpanjang dengan dispensasi baru. */
export const HARI_DISPENSASI_LIST = [1, 2, 3, 4, 5, 6, 7] as const;
export type HariDispensasi = (typeof HARI_DISPENSASI_LIST)[number];

/**
 * POST /ujian/kartu/dispensasi (KASIR; SUPER_ADMIN). Dicatat ke shift kasir yang sedang BUKA milik pemanggil (tanpa shift: 409), jadi
 * `id_shift_kasir` tidak dikirim. `hari` N berarti berlaku sampai akhir hari ke-N dengan hari ini sebagai hari pertama
 * (1 = sampai 23.59 WIB hari ini, 7 = enam hari lagi), dipotong di akhir hari terakhir periode ujian. Hanya untuk siswa yang menunggak:
 * kartu `BLOCKED` atau `EXPIRED_OVERRIDE` (perpanjangan); dispensasi yang masih aktif atau siswa yang sudah lunas ditolak 409.
 */
export interface DispensasiRequest {
  id_siswa: string;
  /** Bawaan: periode ujian aktif. */
  id_periode_ujian?: string;
  hari: HariDispensasi;
  alasan_dispensasi: string;
}

export interface DispensasiHasil {
  id_siswa: string;
  id_periode_ujian: string;
  status_akses: StatusAksesKartu;
  /** ISO. Bisa lebih awal dari yang diminta bila terpotong akhir periode ujian (`dipotong_periode`). */
  berlaku_sampai: string;
  dipotong_periode: boolean;
  /** Dispensasi ke-N pada periode ini. */
  kali_pengajuan_override: number;
  tunggakan: number;
}

/** Baris GET /ujian/kartu/riwayat-override (BND, AJ, KS). Terbaru dulu. */
export interface RiwayatDispensasi {
  id: string;
  created_at: string;
  id_siswa: string;
  nama_siswa: string;
  nis: string | null;
  nama_petugas: string | null;
  alasan_dispensasi: string;
  nominal_tunggakan_saat_itu: number;
  berlaku_mulai: string;
  berlaku_sampai: string;
  /** Masih berlaku sekarang (berlaku_sampai belum lewat dan siswa masih menunggak). */
  aktif: boolean;
}

export interface RingkasanPetugasDispensasi {
  nama_petugas: string;
  jumlah: number;
}

export interface RiwayatDispensasiHasil {
  baris: RiwayatDispensasi[];
  per_petugas: RingkasanPetugasDispensasi[];
}

export interface JadwalUjianKartu {
  tanggal: string;
  no_sesi: number;
  jam_mulai: string;
  jam_selesai: string;
  mata_pelajaran: string;
}

// GET /ujian/kartu/cetak (SIS, ORT, TU, AJ). Desain NONE = 403 (dicek lebih dulu). Penempatan belum DIUMUMKAN = 409.
export interface KartuUjian {
  kartu: {
    status_akses: StatusAksesKartu;
    jenis_desain_kartu: Exclude<DesainKartu, 'NONE'>;
    /** Diisi untuk KARTU_SEMENTARA: kartu kedaluwarsa setelah waktu ini. */
    batas_waktu_sementara: string | null;
  };
  periode: PeriodeUjianRingkas;
  siswa: { id: string; nama_lengkap: string; nis: string | null; nisn: string | null; nama_rombel: string | null };
  peserta: {
    no_peserta: string;
    ruang: { kode_ruangan: string; nama_ruangan: string; lantai: string | null } | null;
    no_kursi: number | null;
  };
  jadwal: JadwalUjianKartu[];
}

// POST /ujian/kartu/cetak-massal (TU, AJ; PRM-05). Evaluasi per siswa: yang terblokir dilaporkan di `gagal[]`.
export interface CetakKartuMassalRequest {
  id_periode_ujian?: string;
  id_siswa: string[];
}

export interface CetakKartuMassalGagal {
  id_siswa: string;
  nama_lengkap: string;
  nis: string | null;
  alasan: string;
  /** 403 tunggakan/dispensasi habis, 409 belum punya nomor peserta, 404 tidak ditemukan. */
  status: number;
}

export interface CetakKartuMassalHasil {
  periode: PeriodeUjianRingkas;
  berhasil: KartuUjian[];
  gagal: CetakKartuMassalGagal[];
}

// ── ADM-37 Periode Ujian: `GET,POST /ujian/periode`, `PATCH /ujian/periode/:id` (AJ) ──

/** Jenis ujian hanya PTS (tengah semester) dan PAS (akhir semester); dipakai pada format nomor peserta (BUG-061). */
export const JENIS_UJIAN_LIST = ['PTS', 'PAS'] as const;
export type JenisUjian = (typeof JENIS_UJIAN_LIST)[number];

export interface PeriodeUjianBaris {
  id: string;
  id_semester: string;
  nama_semester: string;
  /** Kode tahun ajaran dan nomor semester, untuk label "2026/2027 · Ganjil" (BUG-064). */
  kode_tahun_ajaran: string;
  semester_ke: 1 | 2;
  jenis_ujian: JenisUjian;
  tgl_mulai: string;
  tgl_selesai: string;
  is_active: boolean;
  /** true: jenis dan semester tidak bisa diubah lagi, karena penempatan peserta atau jadwal ujian sudah ada (BUG-067). */
  terkunci: boolean;
  status_penempatan: 'BELUM' | 'DRAFT' | 'DIUMUMKAN';
  /** Jumlah jadwal ujian pada periode ini; > 0 berarti tanggal tidak boleh diubah sampai jadwal keluar dari rentang baru. */
  jumlah_jadwal: number;
  /** Jumlah siswa per status kartu; semua 0 sebelum periode pernah diaktifkan. */
  kartu: Record<StatusAksesKartu, number>;
}

export interface PeriodeUjianRequest {
  id_semester: string;
  jenis_ujian: JenisUjian;
  tgl_mulai: string;
  tgl_selesai: string;
}

export type PeriodeUjianPatch = Partial<Omit<PeriodeUjianRequest, 'id_semester'>> & { is_active?: boolean };

export interface PeriodeUjianHasil {
  periode: PeriodeUjianBaris;
  /** Jumlah siswa yang statusnya dievaluasi ulang (`sp_generate_hak_akses`); null bila evaluasi tidak dijalankan. */
  siswa_diproses: number | null;
  /** Jumlah periode LAIN yang juga aktif; > 0 berarti kartu dievaluasi terhadap lebih dari satu periode. */
  aktif_bersamaan: number;
}

// ── F4-07 Jadwal & Penempatan Ujian (ADM-42/43; BUG-065): sesi, ruang, jadwal, penempatan, pengawas, daftar hadir ──

export interface SesiUjianBaris {
  id: string;
  id_periode_ujian: string;
  no_sesi: number;
  jam_mulai: string;
  jam_selesai: string;
  jumlah_jadwal: number;
}

export interface BuatSesiUjianRequest {
  id_periode_ujian: string;
  no_sesi: number;
  jam_mulai: string;
  jam_selesai: string;
}

export interface UbahSesiUjianRequest {
  no_sesi?: number;
  jam_mulai?: string;
  jam_selesai?: string;
}

export interface RuangUjianBaris {
  id: string;
  id_periode_ujian: string;
  id_ruangan: string;
  kode_ruangan: string;
  nama_ruangan: string;
  lantai: string | null;
  kapasitas_ruangan: number | null;
  kapasitas_ujian: number;
  urutan: number;
  jumlah_peserta: number;
}

export interface BuatRuangUjianRequest {
  id_periode_ujian: string;
  id_ruangan: string;
  kapasitas_ujian: number;
  urutan?: number;
}

export interface UbahRuangUjianRequest {
  kapasitas_ujian?: number;
  urutan?: number;
}

export interface JadwalUjianBaris {
  id: string;
  id_periode_ujian: string;
  id_sesi_ujian: string;
  no_sesi: number;
  jam_mulai: string;
  jam_selesai: string;
  tanggal: string;
  id_mata_pelajaran: string;
  kode_mapel: string;
  nama_mapel: string;
  tingkat: string;
  program_keahlian: string | null;
}

export interface BuatJadwalUjianRequest {
  id_periode_ujian: string;
  id_sesi_ujian: string;
  tanggal: string;
  id_mata_pelajaran: string;
  tingkat: string;
  program_keahlian?: string | null;
}

export interface UbahJadwalUjianRequest {
  id_sesi_ujian?: string;
  tanggal?: string;
  id_mata_pelajaran?: string;
  tingkat?: string;
  program_keahlian?: string | null;
}

export interface GeneratePenempatanRequest {
  id_periode_ujian: string;
  strategi: StrategiPenempatan;
}

export interface GeneratePenempatanHasil {
  peserta: number;
  ruang: number;
}

export interface PesertaUjianBaris {
  id: string;
  id_periode_ujian: string;
  id_siswa: string;
  nis: string | null;
  nisn: string | null;
  nama_lengkap: string;
  id_rombel: string | null;
  nama_rombel: string | null;
  no_peserta: string;
  id_ruang_ujian: string;
  kode_ruangan: string;
  nama_ruangan: string;
  no_kursi: number;
}

export interface PindahPesertaRequest {
  id_periode_ujian: string;
  id_siswa: string;
  id_ruang_ujian: string;
  no_kursi: number;
}

export interface UmumkanPenempatanRequest {
  id_periode_ujian: string;
}

export interface DaftarHadirRuang {
  periode: PeriodeUjianRingkas;
  ruang: RuangUjianBaris;
  peserta: PesertaUjianBaris[];
}

export interface PengawasUjianBaris {
  id: string;
  id_periode_ujian: string;
  id_ruang_ujian: string;
  kode_ruangan: string;
  nama_ruangan: string;
  id_sesi_ujian: string;
  no_sesi: number;
  jam_mulai: string;
  jam_selesai: string;
  tanggal: string;
  id_guru: string;
  nama_guru: string;
}

export interface BuatPengawasUjianRequest {
  id_periode_ujian: string;
  id_ruang_ujian: string;
  id_sesi_ujian: string;
  tanggal: string;
  id_guru: string;
}

export interface JadwalUjianSaya {
  periode: PeriodeUjianRingkas;
  peserta: KartuUjian['peserta'] | null;
  jadwal: JadwalUjianKartu[];
  pengawasan: PengawasUjianBaris[];
}
