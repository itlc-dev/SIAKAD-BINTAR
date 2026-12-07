/**
 * Kontrak modul `absensi` (F3-03, KEP-25 absensi dua buku). Sumber: API_AND_DB_LOGIC.md §1.2 baris "Absensi";
 * erd.md `absensi_harian`, `absensi_mapel`, `rekap_absensi_bulanan`; halaman ADM-25, ADM-26, ADM-54; ABSENSI_DUA_BUKU.md.
 * Dua buku yang INDEPENDEN:
 * - Buku harian (kelas): satu status per siswa per hari, ditulis wali kelas atau sekretaris kelas rombel itu (atau AJ).
 *   Sumber rekap bulanan dan angka kehadiran rapor.
 * - Buku mapel: satu status per siswa per jam pelajaran, ditulis guru pengampu jadwal itu (atau AJ), dengan `alasan`.
 *   Tidak masuk rekap dan rapor. Status yang berbeda dari buku harian tampil sebagai konflik untuk wali kelas.
 */

/** Sama dengan CHECK `absensi_harian.status_kehadiran`. */
export const STATUS_KEHADIRAN_LIST = ['HADIR', 'SAKIT', 'IZIN', 'ALPHA'] as const;
export type StatusKehadiran = (typeof STATUS_KEHADIRAN_LIST)[number];

// GET /absensi/rombel-saya (WLK, SEK). Rombel semester aktif yang buku hariannya boleh diisi user ini: diwalikan atau
// ditautkan sebagai akun sekretaris. Sumber pemilih rombel ADM-25 dan ADM-26 bagi selain AJ/KS/BK.
export type PeranAbsensiHarian = 'WALI_KELAS' | 'SEKRETARIS_KELAS';

export interface RombelAbsensiSaya {
  id: string;
  nama_rombel: string;
  peran: PeranAbsensiHarian;
}

// GET /absensi/harian?id_rombel=&tanggal= (WLK atau SEK rombel itu, AJ). Semua siswa AKTIF rombel, termasuk yang belum diisi.
export interface AbsensiHarianQuery {
  id_rombel: string;
  /** `YYYY-MM-DD`, harus di dalam semester aktif. */
  tanggal: string;
}

export interface AbsensiHarianBaris {
  id_siswa: string;
  nomor_urut: number | null;
  nis: string | null;
  nama_lengkap: string;
  /** null = absensi siswa ini belum diisi pada tanggal itu. Belum diisi berbeda dari HADIR. */
  id: string | null;
  status_kehadiran: StatusKehadiran | null;
  keterangan: string | null;
  /** Ada berkas bukti (surat sakit/izin) yang terlampir pada catatan ini. Unduh: GET /absensi/:id/bukti. */
  ada_bukti: boolean;
}

export interface AbsensiHarian {
  id_rombel: string;
  nama_rombel: string;
  tanggal: string;
  baris: AbsensiHarianBaris[];
}

// PUT /absensi/harian?id_rombel=&tanggal= (WLK atau SEK rombel itu, AJ). Bulk upsert, unik siswa + tanggal. Pencatat terakhir
// disimpan di absensi_harian.id_user_pencatat.
// Siswa yang bukan anggota AKTIF rombel = 422. Tanggal di luar semester aktif atau di masa depan = 422.
export interface SimpanAbsensiItem {
  id_siswa: string;
  status_kehadiran: StatusKehadiran;
  keterangan?: string | null;
}

export interface SimpanAbsensiRequest {
  items: SimpanAbsensiItem[];
}

export interface SimpanAbsensiHasil {
  disimpan: number;
  /** Bulan rekap yang dihitung ulang, mis. `{ bulan: 11, tahun: 2026 }`. */
  rekap: { bulan: number; tahun: number };
}

// GET /absensi/rekap?id_rombel=&id_siswa=&bulan=&tahun= (AJ, KS, WLK, BK, SIS, ORT).
// Satu dari id_rombel atau id_siswa wajib. SIS hanya dirinya; ORT hanya anaknya; WLK hanya rombel perwaliannya.
export interface RekapAbsensiQuery {
  id_rombel?: string;
  id_siswa?: string;
  bulan?: number;
  tahun?: number;
}

export interface RekapAbsensi {
  id_siswa: string;
  nama_lengkap: string;
  nis: string | null;
  id_rombel: string;
  nama_rombel: string;
  bulan: number;
  tahun: number;
  total_hadir: number;
  total_sakit: number;
  total_izin: number;
  total_alpha: number;
  /** SEMENTARA: jumlah hari yang tercatat (GAP-13). ADM-26 menyembunyikannya. */
  total_hari_efektif: number;
  persentase_kehadiran: number;
}

// POST /absensi/:id/bukti (multipart `file`: PDF, JPEG, atau PNG, maks 10 MB; WLK rombel itu, AJ). Hanya catatan SAKIT atau IZIN.
// Sekretaris kelas tidak mengunggah dan tidak membuka bukti (surat sakit adalah data pribadi siswa lain).
// Unggahan baru menggantikan bukti lama (berkas lama dibersihkan GC). Penyimpanan: disk VPS 2 (USL-018).
export interface BuktiAbsensiHasil {
  id: string;
  ada_bukti: true;
}

// POST /absensi/rekap/hitung (AJ). Koreksi manual: hitung ulang rekap semua siswa semester aktif untuk satu bulan.
// Isi `bulan` dan `tahun` bersamaan; kosong = bulan ini (WIB). Job malam memanggil fungsi SQL yang sama.
export interface HitungRekapRequest {
  bulan?: number;
  tahun?: number;
}

export interface HitungRekapHasil {
  bulan: number;
  tahun: number;
  /** Jumlah baris rekap yang ditulis ulang. */
  baris: number;
}

// ─── Buku mapel (ADM-54, KEP-25) ────────────────────────────────────────────────────────────────

// GET /absensi/mapel/sesi?tanggal= (GM, WLK, AJ). Jam pelajaran user pada hari tanggal itu, semester aktif (dari jadwal_pelajaran).
// GM/WLK: jadwal mengajarnya sendiri. AJ: semua jadwal semester aktif pada hari itu. Tanggal masa depan boleh dilihat, tidak boleh diisi.
export interface SesiAbsensiMapel {
  /**
   * Jadwal yang berlaku sekarang untuk jam ini. null = sesi RIWAYAT: jadwal sudah dipindah, tetapi presensi tanggal itu masih ada di
   * `absensi_mapel` (BUG-095). Sesi riwayat dibuka dengan `id_pengampu` + `id_slot_jam`.
   */
  id_jadwal: string | null;
  /** true bila sesi ini hanya ada di riwayat presensi (jadwalnya sudah dipindah atau dihapus). */
  riwayat: boolean;
  id_pengampu: string;
  id_rombel: string;
  nama_rombel: string;
  id_slot_jam: string;
  jam_ke: number;
  /** `HH:MM` */
  jam_mulai: string;
  jam_selesai: string;
  kode_mapel: string;
  nama_mapel: string;
  nama_guru: string;
  /** Siswa peserta: anggota AKTIF rombel; untuk mapel agama hanya siswa yang agamanya sesuai `mata_pelajaran.untuk_agama`. */
  jumlah_peserta: number;
  /** Peserta yang sudah punya catatan buku mapel pada tanggal dan jam itu. */
  jumlah_terisi: number;
}

// GET /absensi/mapel?id_jadwal=&tanggal= atau ?id_pengampu=&id_slot_jam=&tanggal= untuk sesi riwayat (guru pengampu jadwal itu, AJ; WLK rombel itu baca).
export interface AbsensiMapelQuery {
  id_jadwal?: string;
  /** Sesi riwayat (BUG-095): pasangan pengampu + slot jam yang pernah punya presensi, tanpa jadwal yang berlaku. */
  id_pengampu?: string;
  id_slot_jam?: string;
  /** `YYYY-MM-DD`, di dalam semester aktif dan jatuh pada hari jam pelajaran itu. */
  tanggal: string;
}

export interface AbsensiMapelBaris {
  id_siswa: string;
  nomor_urut: number | null;
  nis: string | null;
  nama_lengkap: string;
  /** null = belum diisi untuk jam ini. */
  id: string | null;
  status_kehadiran: StatusKehadiran | null;
  alasan: string | null;
  /**
   * Status siswa ini di buku HARIAN pada tanggal yang sama, hanya untuk dilihat dan disalin guru ke buku mapel (KEP-25). Hanya status:
   * tanpa keterangan dan bukti (data wali kelas). null = absensi harian siswa ini belum diisi. Hanya bacaan; menyalinnya ke isian
   * adalah tindakan di klien, dan baru menjadi data mapel saat disimpan. Buku mapel tetap independen dari buku harian.
   */
  status_harian: StatusKehadiran | null;
}

export interface AbsensiMapel {
  sesi: SesiAbsensiMapel;
  tanggal: string;
  baris: AbsensiMapelBaris[];
}

// PUT /absensi/mapel?id_jadwal=&tanggal= (guru pengampu jadwal itu, AJ). Bulk upsert, unik siswa + tanggal + slot jam.
// Siswa yang bukan peserta = 422. Tanggal di luar semester aktif, di masa depan, atau bukan hari jam itu = 422.
// Tidak menyentuh absensi_harian, rekap bulanan, atau rapor.
export interface SimpanAbsensiMapelItem {
  id_siswa: string;
  status_kehadiran: StatusKehadiran;
  /** Alasan tidak hadir di jam ini, maks 255 karakter. Kosong = null. */
  alasan?: string | null;
}

export interface SimpanAbsensiMapelRequest {
  items: SimpanAbsensiMapelItem[];
}

export interface SimpanAbsensiMapelHasil {
  disimpan: number;
}

// ─── Konflik dua buku (ADM-25 panel "Perlu Ditinjau", KEP-25) ───────────────────────────────────

// GET /absensi/konflik?id_rombel=&tanggal= (WLK rombel itu, AJ). Sumber: view v_konflik_absensi.
// Konflik = catatan buku mapel yang statusnya berbeda dari buku harian siswa yang sama pada tanggal yang sama. Belum diisi bukan konflik.
export interface KonflikAbsensiQuery {
  id_rombel: string;
  tanggal: string;
}

export interface KonflikAbsensiMapel {
  id_absensi_mapel: string;
  jam_ke: number;
  jam_mulai: string;
  jam_selesai: string;
  nama_mapel: string;
  nama_guru: string;
  status_kehadiran: StatusKehadiran;
  alasan: string | null;
}

export interface KonflikAbsensi {
  id_siswa: string;
  nomor_urut: number | null;
  nis: string | null;
  nama_lengkap: string;
  status_harian: StatusKehadiran;
  keterangan_harian: string | null;
  /** Urut jam_ke. */
  mapel: KonflikAbsensiMapel[];
}

// ─── Riwayat absensi harian siswa / orang tua (GET /absensi/riwayat, ROLE-02) ──────────────────

export interface RiwayatAbsensiQuery {
  bulan?: number;
  tahun?: number;
  id_siswa?: string;
}

export interface RiwayatAbsensiItem {
  id: string;
  /** `YYYY-MM-DD`. */
  tanggal: string;
  status_kehadiran: StatusKehadiran;
  /** `HH:MM` atau null. */
  jam_masuk: string | null;
  /** `HH:MM` atau null. */
  jam_pulang: string | null;
  keterangan: string | null;
  ada_bukti: boolean;
}
