/**
 * Kontrak modul `rapor` (sprint Putaran 3: hanya hitung nilai rapor; Putaran 4 melanjutkan daftar, catatan, persetujuan, PDF).
 * Sumber: API_AND_DB_LOGIC.md §1.3 `POST /rapor/intrakurikuler/hitung`, §3.2.1; SQL `sp_hitung_rapor_rombel` (20_rapor.sql).
 */

/** `rapor_intrakurikuler.jenis_rapor`: STS = tengah semester, SAS = akhir semester. */
export const JENIS_RAPOR_LIST = ['STS', 'SAS'] as const;
export type JenisRapor = (typeof JENIS_RAPOR_LIST)[number];

// POST /rapor/intrakurikuler/hitung (GM pengampu sendiri, WLK rombel itu, AJ). Aman diulang; tidak menyentuh deskripsi custom.
// Rapor terkunci dilewati. Pengampu sedang dihitung sesi lain = 409. Bobot/template belum dikonfigurasi = 422.
export interface HitungRaporRequest {
  id_pengampu: string;
  /** Bawaan SAS. */
  jenis_rapor?: JenisRapor;
  /** Wajib (3-500 karakter) bila admin menghitung rapor saat periode input ditutup (K-13, BUG-117). */
  alasan_override?: string;
}

export interface HitungRaporHasil {
  dihitung: number;
  /** Siswa tanpa SLM atau tanpa SAS/STS: nilai akhir kosong, rapornya belum bisa disetujui. */
  belum_lengkap: number;
  terkunci: number;
  /** Mapel agama yang bukan agama siswa. */
  dilewati_agama: number;
}

// ─── Putaran 4: daftar, catatan, ajukan, setujui, PDF ber-QR (F5-05, F5-06) ─────────────────────────────────────
// Sumber: API_AND_DB_LOGIC.md §1.2 baris Penilaian/Rapor, §4.3; SQL 40_ttd_pdf.sql (sp_ajukan_rapor, sp_kembalikan_rapor, sp_setujui_rapor).

/** `rapor_catatan.status_rapor`. DRAFT -> DIAJUKAN (wali kelas) -> DISETUJUI (kepala sekolah, terkunci). Admin jenjang bisa membuka DISETUJUI kembali ke DRAFT untuk koreksi. */
export const STATUS_RAPOR_LIST = ['DRAFT', 'DIAJUKAN', 'DISETUJUI'] as const;
export type StatusRapor = (typeof STATUS_RAPOR_LIST)[number];

/** `rapor_catatan.keputusan`. Wajib di semester genap sebelum diajukan; setelah disetujui tidak bisa diisi lagi (rapor terkunci). */
export const KEPUTUSAN_RAPOR_LIST = ['NAIK', 'TINGGAL', 'LULUS'] as const;
export type KeputusanRapor = (typeof KEPUTUSAN_RAPOR_LIST)[number];

/** Tingkat kelas akhir per jenjang; sama dengan `fn_tingkat_akhir()` di 24_kenaikan.sql (BUG-083). Kode jenjang selain SD/SMP/MTS = 12. */
export function tingkatAkhirJenjang(jenjang: string): number {
  const j = jenjang.toUpperCase();
  return j === 'SD' ? 6 : j === 'SMP' || j === 'MTS' ? 9 : 12;
}

/**
 * Pilihan keputusan yang sah (BUG-083, BUG-084): Ganjil tanpa keputusan; Genap bukan kelas akhir NAIK atau TINGGAL; Genap kelas akhir
 * LULUS atau TINGGAL. `tingkat` null (tidak diketahui) dianggap bukan kelas akhir.
 */
export function pilihanKeputusan(semesterKe: number, tingkat: number | null, akhir: number): KeputusanRapor[] {
  if (semesterKe !== 2) return [];
  return tingkat !== null && tingkat >= akhir ? ['LULUS', 'TINGGAL'] : ['NAIK', 'TINGGAL'];
}

/** Kalimat keputusan yang sama dengan PDF rapor: "Naik ke kelas 11", "Tinggal di kelas 10", "Lulus". */
export function kalimatKeputusan(keputusan: KeputusanRapor, tingkat: number | null): string {
  if (keputusan === 'LULUS') return 'Lulus';
  if (tingkat === null) return keputusan === 'NAIK' ? 'Naik kelas' : 'Tinggal kelas';
  return keputusan === 'NAIK' ? `Naik ke kelas ${tingkat + 1}` : `Tinggal di kelas ${tingkat}`;
}

/** Jumlah hari Senin sampai Sabtu antara dua tanggal `YYYY-MM-DD` (batas termasuk); sama dengan `fn_hari_semester` (BUG-087). */
export function hariSemester(mulai: string, selesai: string): number {
  const a = Date.parse(`${mulai}T00:00:00Z`);
  const b = Date.parse(`${selesai}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return 0;
  let n = 0;
  for (let t = a; t <= b; t += 86_400_000) if (new Date(t).getUTCDay() !== 0) n += 1;
  return n;
}

/**
 * Status PDF rapor: BELUM = belum disetujui; DIPROSES = disetujui, PDF belum ATTACHED (pdf-worker bekerja);
 * SIAP = PDF ber-QR bisa diunduh lewat `GET /rapor/:id_siswa/pdf`.
 */
export const STATUS_PDF_RAPOR_LIST = ['BELUM', 'DIPROSES', 'SIAP'] as const;
export type StatusPdfRapor = (typeof STATUS_PDF_RAPOR_LIST)[number];

/** `rapor_sikap_k13.predikat_spiritual` & `predikat_sosial` (CHECK `ck_sikap_k13_*`). */
export const PREDIKAT_SIKAP_K13_LIST = ['SB', 'B', 'C', 'K'] as const;
export type PredikatSikapK13 = (typeof PREDIKAT_SIKAP_K13_LIST)[number];

export const LABEL_PREDIKAT_SIKAP_K13: Record<PredikatSikapK13, string> = {
  SB: 'Sangat Baik',
  B: 'Baik',
  C: 'Cukup',
  K: 'Kurang',
};

/** Satu baris `GET /rapor/intrakurikuler?id_rombel=&id_semester=` (dari `v_rapor_intrakurikuler`, KEP-12). */
export interface RaporBarisIntrakurikuler {
  id: string;
  id_siswa: string;
  id_mata_pelajaran: string;
  nama_mapel_rapor: string;
  kelompok_mapel: string | null;
  urutan_rapor: number | null;
  jenis_rapor: JenisRapor;
  jenis_kurikulum: 'MERDEKA' | 'K13';
  nilai_akhir_angka: number | null;
  predikat: string | null;
  /** Deskripsi efektif: custom wali kelas bila ada, kalau tidak yang otomatis. */
  deskripsi_capaian: string | null;
  /** Referensi deskripsi otomatis & custom untuk modal Edit Capaian Kompetensi (FITUR-04 / AUD-07). */
  deskripsi_capaian_otomatis?: string | null;
  deskripsi_capaian_custom?: string | null;
  is_deskripsi_custom?: boolean;
  nama_siswa?: string;
  is_locked: boolean;
  /** Kurikulum Merdeka (BUG-056): jumlah LM yang memiliki nilai sumatif dan total LM terdaftar untuk mapel+tingkat rombel itu. */
  jumlah_lm?: number | null;
  total_lm_terdaftar?: number | null;
  /** Kurikulum 2013 (`rapor_detail_k13`): KKM, nilai & predikat Pengetahuan/Keterampilan, serta deskripsi efektif masing-masing. */
  kkm?: number | null;
  nilai_pengetahuan?: number | null;
  predikat_pengetahuan?: string | null;
  deskripsi_pengetahuan?: string | null;
  deskripsi_pengetahuan_otomatis?: string | null;
  deskripsi_pengetahuan_custom?: string | null;
  nilai_keterampilan?: number | null;
  predikat_keterampilan?: string | null;
  deskripsi_keterampilan?: string | null;
  deskripsi_keterampilan_otomatis?: string | null;
  deskripsi_keterampilan_custom?: string | null;
}

/**
 * `PATCH /rapor/intrakurikuler/:id/deskripsi`. `null` = kembali memakai deskripsi otomatis.
 * Untuk Merdeka: kirim `deskripsi_capaian_custom`. Untuk K13: boleh kirim `deskripsi_pengetahuan_custom` dan/atau `deskripsi_keterampilan_custom`.
 * 423 bila rapor terkunci atau periode ditutup.
 */
export interface UbahDeskripsiRaporRequest {
  deskripsi_capaian_custom?: string | null;
  deskripsi_pengetahuan_custom?: string | null;
  deskripsi_keterampilan_custom?: string | null;
  alasan_override?: string;
}

/**
 * Satu siswa pada `GET /rapor/catatan?id_rombel=&id_semester=` (WLK rombel itu, AJ, KS): catatan wali kelas, kehadiran, keputusan,
 * status, dan kelengkapan nilai SAS. Siswa yang catatannya belum dibuat tampil DRAFT dengan kehadiran dari `rekap_absensi_bulanan`.
 */
export interface RaporCatatanSiswa {
  id_siswa: string;
  nomor_urut: number | null;
  nama_lengkap: string;
  catatan_wali_kelas: string | null;
  sakit: number;
  izin: number;
  alpha: number;
  keputusan: KeputusanRapor | null;
  /** Tingkat kelas siswa (angka) dan pilihan keputusan yang sah untuk semester ini (BUG-083, BUG-084); kosong di semester Ganjil. */
  tingkat: number | null;
  pilihan_keputusan: KeputusanRapor[];
  /** Jumlah hari semester (Senin-Sabtu): batas atas sakit + izin + alpha (BUG-087). */
  hari_semester: number;
  status_rapor: StatusRapor;
  is_locked: boolean;
  /** Mapel wajib (pengampu aktif rombel, mapel agama lain dilewati) dan yang sudah punya nilai akhir SAS. */
  mapel_total: number;
  mapel_lengkap: number;
  /** Mapel SAS dengan nilai akhir di bawah KKM. KKM hanya ada pada rapor K13; Kurikulum Merdeka selalu 0. Dasar peringatan keputusan NAIK. */
  mapel_di_bawah_kkm: number;
  pdf: StatusPdfRapor;
  /** Mapel yang nilai sumbernya berubah sesudah Hitung terakhir (BUG-052). > 0 akan ditolak saat ajukan/setujui sampai Hitung ulang. */
  mapel_basi?: number;
  /** Mapel Kurikulum Merdeka dengan jumlah LM bernilai kurang dari total LM terdaftar (BUG-056). */
  mapel_lm_kurang?: number;
  /** Jumlah kehadiran terbaru dari `rekap_absensi_bulanan` untuk mendeteksi kehadiran rapor yang tertinggal saat DRAFT (BUG-057). */
  rekap_sakit?: number;
  rekap_izin?: number;
  rekap_alpha?: number;
  /** Alasan pengembalian terakhir kepala sekolah dari `audit_log` (`KEMBALIKAN_RAPOR`) selama status masih DRAFT (BUG-058). */
  catatan_pengembalian?: string | null;
  dikembalikan_pada?: string | null;
  /** Kurikulum rombel (`MERDEKA` atau `K13`), untuk menyesuaikan tampilan ADM-20 (Sikap K13, KKM, Leger). */
  jenis_kurikulum?: 'MERDEKA' | 'K13' | null;
  /** Ringkasan predikat sikap K13 (`rapor_sikap_k13`), bila rombel memakai Kurikulum 2013. */
  predikat_spiritual?: PredikatSikapK13 | null;
  predikat_sosial?: PredikatSikapK13 | null;
}

/** Satu baris `GET /rapor/sikap-k13?id_rombel=&id_semester=` (WLK, AJ, KS, WK). */
export interface RaporSikapK13Siswa {
  id_siswa: string;
  nomor_urut: number | null;
  nama_lengkap: string;
  predikat_spiritual: PredikatSikapK13 | null;
  deskripsi_spiritual: string | null;
  predikat_sosial: PredikatSikapK13 | null;
  deskripsi_sosial: string | null;
  status_rapor: StatusRapor;
  is_locked: boolean;
}

/** `PUT /rapor/sikap-k13` (WLK rombel itu, AJ). Hanya saat DRAFT; terkunci atau periode SAS ditutup = 423. */
export interface SimpanSikapK13Request {
  id_siswa: string;
  id_semester: string;
  predikat_spiritual?: PredikatSikapK13 | null;
  deskripsi_spiritual?: string | null;
  predikat_sosial?: PredikatSikapK13 | null;
  deskripsi_sosial?: string | null;
  alasan_override?: string;
}

/** Kolom mapel pada Leger Rombel (`GET /rapor/leger`). */
export interface LegerMapelInfo {
  id_mata_pelajaran: string;
  kode_mapel: string;
  nama_mapel: string;
  kkm: number | null;
}

export interface LegerNilaiMapel {
  akhir: number | null;
  predikat: string | null;
  pengetahuan?: number | null;
  predikat_pengetahuan?: string | null;
  keterampilan?: number | null;
  predikat_keterampilan?: string | null;
  kkm?: number | null;
}

export interface LegerBarisSiswa {
  nomor_urut: number | null;
  id_siswa: string;
  nisn: string | null;
  nama_lengkap: string;
  /** Peta `kode_mapel` -> rincian nilai akhir (dan P/K untuk K13). */
  nilai: Record<string, LegerNilaiMapel>;
  jumlah: number | null;
  rata_rata: number | null;
  peringkat: number;
  peringkat_unik: number;
}

/** Respons `GET /rapor/leger?id_rombel=&id_semester=&jenis_rapor=`. */
export interface LegerRombel {
  id_rombel: string;
  id_semester: string;
  jenis_rapor: JenisRapor;
  jenis_kurikulum: 'MERDEKA' | 'K13' | null;
  mapel: LegerMapelInfo[];
  baris: LegerBarisSiswa[];
}

/** `POST /rapor/catatan/segarkan-absensi` (WLK, AJ; BUG-057). Menyinkronkan kehadiran rapor DRAFT dari `rekap_absensi_bulanan`. */
export interface SegarkanAbsensiRaporRequest {
  id_rombel: string;
  id_semester: string;
  alasan_override?: string;
}

export interface SegarkanAbsensiRaporHasil {
  diperbarui: number;
}

/** `PUT /rapor/catatan` (WLK rombel itu, AJ). Hanya kolom isian; status dan kunci berubah lewat ajukan/setujui. 423 bila terkunci atau periode SAS ditutup. */
export interface SimpanCatatanRaporRequest {
  id_siswa: string;
  id_semester: string;
  catatan_wali_kelas?: string | null;
  sakit?: number;
  izin?: number;
  alpha?: number;
  keputusan?: KeputusanRapor | null;
  alasan_override?: string;
}

/** `POST /rapor/ajukan` (WLK, AJ) dan `POST /rapor/setujui` (KS). */
export interface AjukanRaporRequest {
  id_siswa: string[];
  id_semester: string;
  alasan_override?: string;
}

/** `POST /rapor/kembalikan` (KS). Catatan wajib; status kembali DRAFT. */
export interface KembalikanRaporRequest extends AjukanRaporRequest {
  catatan: string;
}

/** `POST /rapor/buka-persetujuan` (AJ). DISETUJUI kembali DRAFT untuk koreksi keputusan; alasan wajib. 409 bila siswa sudah punya data di rombel tujuan. */
export interface BukaPersetujuanRaporRequest extends AjukanRaporRequest {
  alasan: string;
}

/** Ringkasan antrean persetujuan rapor per rombel untuk Kepala Sekolah (`GET /rapor/antrean-ringkasan`, UX-WF-A12). */
export interface RingkasanAntreanRombel {
  id_rombel: string;
  nama_rombel: string;
  tingkat: string;
  total_siswa: number;
  diajukan: number;
  disetujui: number;
  draft: number;
}

/** Hasil per siswa untuk aksi massal: satu siswa gagal tidak membatalkan yang lain (satu transaksi per siswa). */
export interface HasilAksiRaporSiswa {
  id_siswa: string;
  berhasil: boolean;
  /** Pesan galat dari database (mis. "Nilai rapor belum lengkap (2 dari 14 mapel kosong)") bila gagal. */
  pesan: string | null;
  /** HTTP-like: 403, 404, 409, 422, 423; null bila berhasil. */
  status: number | null;
}

export interface HasilAksiRapor {
  berhasil: number;
  gagal: number;
  hasil: HasilAksiRaporSiswa[];
}

/** `GET /rapor/saya` (SIS; ORT dengan `id_siswa` anak). Satu baris per semester yang punya rapor. */
export interface RaporSayaItem {
  id_siswa: string;
  id_semester: string;
  nama_semester: string;
  nama_tahun_ajaran: string;
  status_rapor: StatusRapor;
  pdf: StatusPdfRapor;
}

/** Satu baris mata pelajaran pada Transkrip Nilai siswa (`GET /rapor/transkrip-saya`). */
export interface TranskripMapelItem {
  id_mata_pelajaran: string;
  nama_mapel: string;
  kelompok_mapel: string | null;
  urutan_rapor: number | null;
  jenis_kurikulum: 'MERDEKA' | 'K13';
  nilai_akhir_angka: number | null;
  predikat: string | null;
  deskripsi_capaian: string | null;
  kkm?: number | null;
  nilai_pengetahuan?: number | null;
  predikat_pengetahuan?: string | null;
  deskripsi_pengetahuan?: string | null;
  nilai_keterampilan?: number | null;
  predikat_keterampilan?: string | null;
  deskripsi_keterampilan?: string | null;
}

export interface TranskripSikapK13 {
  predikat_spiritual: PredikatSikapK13 | null;
  deskripsi_spiritual: string | null;
  predikat_sosial: PredikatSikapK13 | null;
  deskripsi_sosial: string | null;
}

/** Satu semester pada Transkrip Nilai siswa. Nilai dan ringkasan hanya diisi bila `status_rapor === 'DISETUJUI'`. */
export interface TranskripSemesterItem {
  id_semester: string;
  kode_tahun_ajaran: string;
  nama_tahun_ajaran: string;
  semester_ke: 1 | 2;
  nama_semester: string;
  nama_rombel: string;
  tingkat: string | null;
  fase: string | null;
  status_rapor: StatusRapor;
  /**
   * Syarat tampil: SPP semester ini lunas (tidak ada tagihan kategori SPP berstatus BELUM_BAYAR/SEBAGIAN pada semester itu).
   * `false` = nilai disembunyikan (`mapel: []`, ringkasan `null`) walau rapor sudah DISETUJUI.
   */
  spp_lunas: boolean;
  /** Total sisa tagihan SPP semester ini (0 bila lunas atau belum ada tagihan). */
  sisa_spp: number;
  mapel: TranskripMapelItem[];
  rata_rata: number | null;
  sakit: number | null;
  izin: number | null;
  alpha: number | null;
  catatan_wali_kelas: string | null;
  keputusan: KeputusanRapor | null;
  /** Sikap Spiritual & Sosial K13 (hanya diisi bila semester K13 dan disetujui + SPP lunas). */
  sikap_k13?: TranskripSikapK13 | null;
}

/** Respons `GET /rapor/transkrip-saya` (SO-02 Transkrip Nilai portal siswa). */
export interface TranskripNilaiSiswa {
  sekolah: string;
  jenjang: string;
  alamat: string | null;
  siswa: {
    id: string;
    nama_lengkap: string;
    nis: string;
    nisn: string | null;
  };
  semester: TranskripSemesterItem[];
}

/**
 * `POST /rapor/intrakurikuler/hitung-rombel` (WLK rombel itu, AJ): menghitung SEMUA mapel aktif satu rombel (ADM-20 "Hitung semua").
 * Satu transaksi per mapel; mapel yang sedang dihitung sesi lain (409) atau ditolak database dicatat di `gagal`, mapel lain tetap jalan.
 */
export interface HitungRaporRombelRequest {
  id_rombel: string;
  id_semester: string;
  /** Bawaan SAS. */
  jenis_rapor?: JenisRapor;
  alasan_override?: string;
}

export interface HitungRaporRombelHasil {
  /** Mapel aktif rombel itu dan berapa yang berhasil diproses. */
  mapel_total: number;
  mapel_diproses: number;
  /** Jumlah baris rapor (siswa x mapel) yang dihitung, belum lengkap, dan dilewati karena terkunci, dijumlah dari semua mapel. */
  rapor_dihitung: number;
  belum_lengkap: number;
  terkunci: number;
  gagal: { id_pengampu: string; pesan: string; status: number }[];
}

// ─── Gelombang 1 N4: Ekspor Rapor ZIP per Jenjang (F5-16 / USL-020 / ADM-53) ────────────────────────────────────

/** Query `GET /rapor/ekspor-zip/ringkasan` dan `GET /rapor/ekspor-zip` (ADMIN_JENJANG, SUPER_ADMIN). */
export interface EksporRaporQuery {
  id_semester: string;
  /** Opsional: bila diisi hanya mengekspor satu rombel pada semester itu. */
  id_rombel?: string;
}

export interface RingkasanEksporRaporRombel {
  id_rombel: string;
  nama_kelas: string;
  nama_rombel: string;
  total_siswa: number;
  siap: number;
  diproses: number;
  belum_final: number;
}

/** Pratinjau kesiapan ekspor rapor ZIP sebelum mengunduh (ADM-53). */
export interface RingkasanEksporRapor {
  jenjang: string;
  id_semester: string;
  kode_tahun_ajaran: string;
  nama_tahun_ajaran: string;
  nama_semester: string;
  id_rombel: string | null;
  nama_rombel: string | null;
  total_siswa: number;
  total_siap: number;
  total_diproses: number;
  total_belum_final: number;
  estimasi_ukuran_bytes: number;
  rombel: RingkasanEksporRaporRombel[];
}
