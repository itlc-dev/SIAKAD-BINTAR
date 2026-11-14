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
