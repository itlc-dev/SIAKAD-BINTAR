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
}

export interface HitungRaporHasil {
  dihitung: number;
  /** Siswa tanpa SLM atau tanpa SAS/STS: nilai akhir kosong, rapornya belum bisa disetujui. */
  belum_lengkap: number;
  terkunci: number;
  /** Mapel agama yang bukan agama siswa. */
  dilewati_agama: number;
}
