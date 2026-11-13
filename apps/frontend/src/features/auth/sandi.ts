import { SANDI_MIN_PANJANG } from '@siakad/shared-types';

export type FieldSandi = 'sandi_lama' | 'sandi_baru' | 'ulang';

/** Pemeriksaan sisi klien. Aturan NISN dan tanggal lahir hanya bisa diperiksa server (422 per field). */
export function periksaFormSandi(lama: string, baru: string, ulang: string): Partial<Record<FieldSandi, string>> {
  const g: Partial<Record<FieldSandi, string>> = {};
  if (!lama) g.sandi_lama = 'Kata sandi saat ini wajib diisi';
  if (baru.length < SANDI_MIN_PANJANG) g.sandi_baru = `Minimal ${SANDI_MIN_PANJANG} karakter`;
  else if (baru === lama) g.sandi_baru = 'Tidak boleh sama dengan kata sandi saat ini';
  if (ulang !== baru) g.ulang = 'Ulangi kata sandi baru dengan tepat';
  return g;
}
