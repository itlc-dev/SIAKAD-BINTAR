import type { ImportBarisGagal, TerapkanImporResult } from '@siakad/shared-types';

// Fungsi murni untuk ImportWizard (ADM-07), agar mudah diuji (BUG-007).

/** Hanya `.csv`: backend menerima CSV mentah (`Content-Type: text/csv`), bukan Excel dan bukan multipart. */
export const adalahCsv = (nama: string): boolean => /\.csv$/i.test(nama);

/** Ekstensi yang diterima per format impor. Jenis Dapodik memakai `.xlsx` (bukan `.xls` lama). */
export const adalahBerkasImpor = (nama: string, format: 'csv' | 'xlsx'): boolean => (format === 'xlsx' ? /\.xlsx$/i.test(nama) : adalahCsv(nama));

/** Teks ringkasan setelah "Terapkan". Bagian orang tua dan penempatan hanya muncul untuk impor Dapodik (kolom opsional di respons). */
export function ringkasanHasil(h: TerapkanImporResult): string[] {
  const baris = [`${h.ditambah} ditambah, ${h.diperbarui} diperbarui, ${h.dilewati} dilewati (bergalat).`];
  if (h.ortu_ditambah !== undefined) baris.push(`Orang tua: ${h.ortu_ditambah} ditambah, ${h.ortu_diperbarui ?? 0} diperbarui.`);
  if (h.ditempatkan !== undefined) {
    baris.push(`Penempatan: ${h.ditempatkan} siswa ditempatkan ke rombel semester aktif (${h.kelas_baru ?? 0} kelas dan ${h.rombel_baru ?? 0} rombel baru dibuat).`);
    if (h.penempatan_dilewati) baris.push(`${h.penempatan_dilewati} siswa sudah aktif di rombel lain pada semester ini dan tidak dipindahkan.`);
    if (h.tanpa_kelas) baris.push(`${h.tanpa_kelas} siswa diimpor tanpa kelas (kolom kelas kosong).`);
    if (h.tanpa_semester_aktif) baris.push(`${h.tanpa_semester_aktif} siswa belum ditempatkan karena belum ada semester aktif.`);
  }
  return baris;
}

/**
 * Baris untuk "Unduh daftar kesalahan". Isi baris (`data`) sengaja tidak ikut: bisa memuat NIK atau nama siswa. `no_baris` adalah
 * nomor baris di berkas (header = baris 1).
 */
export function barisKesalahanCsv(gagal: ImportBarisGagal[]): (string | number)[][] {
  return [['baris', 'galat'], ...gagal.map((g): (string | number)[] => [g.no_baris, g.galat.join('; ')])];
}
