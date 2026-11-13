/**
 * Kontrak modul `absensi` (F3-03 MVP, sprint Putaran 2). Sumber: API_AND_DB_LOGIC.md §1.2 baris "Absensi";
 * erd.md `absensi_harian`, `rekap_absensi_bulanan`; halaman ADM-25, ADM-26.
 * SEMENTARA: KEP-07 belum diputuskan. Absensi = harian per rombel, ditulis wali kelas rombel itu (atau ADMIN_JENJANG),
 * GAP-13 opsi A. Rekap bulanan dihitung ulang saat PUT (job malam belum ada).
 */

/** Sama dengan CHECK `absensi_harian.status_kehadiran`. */
export const STATUS_KEHADIRAN_LIST = ['HADIR', 'SAKIT', 'IZIN', 'ALPHA'] as const;
export type StatusKehadiran = (typeof STATUS_KEHADIRAN_LIST)[number];

// GET /absensi/harian?id_rombel=&tanggal= (WLK rombel itu, AJ). Semua siswa AKTIF rombel, termasuk yang belum diisi.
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

// PUT /absensi/harian?id_rombel=&tanggal= (WLK rombel itu, AJ). Bulk upsert, unik siswa + tanggal.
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
