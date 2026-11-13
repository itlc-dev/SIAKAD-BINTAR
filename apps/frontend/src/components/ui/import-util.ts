import type { ImportBarisGagal } from '@siakad/shared-types';

// Fungsi murni untuk ImportWizard (ADM-07), agar mudah diuji (BUG-007).

/** Hanya `.csv`: backend menerima CSV mentah (`Content-Type: text/csv`), bukan Excel dan bukan multipart. */
export const adalahCsv = (nama: string): boolean => /\.csv$/i.test(nama);

/**
 * Baris untuk "Unduh daftar kesalahan". Isi baris (`data`) sengaja tidak ikut: bisa memuat NIK atau nama siswa. `no_baris` adalah
 * nomor baris di berkas (header = baris 1).
 */
export function barisKesalahanCsv(gagal: ImportBarisGagal[]): (string | number)[][] {
  return [['baris', 'galat'], ...gagal.map((g): (string | number)[] => [g.no_baris, g.galat.join('; ')])];
}
