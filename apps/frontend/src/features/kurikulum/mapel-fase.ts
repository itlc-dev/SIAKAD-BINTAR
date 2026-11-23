import { faseUntukTingkat } from '@siakad/shared-types';

/**
 * Isian fase di form Mata Pelajaran. Server yang menentukan fase (BUG-108); form hanya menampilkannya agar tidak bisa diisi
 * bertentangan dengan tingkat. Tingkat kosong = mapel berlaku untuk semua tingkat, fasenya kosong ("Mengikuti kelas").
 */
export function faseDariTingkat(tingkat: string | null | undefined): string {
  return tingkat ? (faseUntukTingkat(tingkat) ?? '') : '';
}
