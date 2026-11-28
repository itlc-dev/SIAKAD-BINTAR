import { labelSemester, type Semester } from '@siakad/shared-types';

export type StatusPeriodeSemester = 'AKTIF' | 'LAMPAU' | 'MENDATANG' | 'NONAKTIF';

/** Status relatif satu semester terhadap semester aktif saat ini (K-14: BUG-112, BUG-114). */
export function statusPeriodeSemester(s: Pick<Semester, 'id' | 'is_active' | 'tgl_mulai'>, aktif: Pick<Semester, 'id' | 'tgl_mulai'> | null): StatusPeriodeSemester {
  if (s.is_active) return 'AKTIF';
  if (!aktif) return 'NONAKTIF';
  return s.tgl_mulai < aktif.tgl_mulai ? 'LAMPAU' : 'MENDATANG';
}

/** Label konfirmasi yang wajib diketik admin di dialog Naik Semester (PRM-16), mis. `2026/2027 · Semester Genap`. */
export function labelKonfirmasiSemester(s: Pick<Semester, 'kode_tahun_ajaran' | 'semester_ke'>): string {
  return labelSemester(s);
}

/** Mencocokkan ketikan konfirmasi (tanpa membedakan besar-kecil huruf dan spasi ujung). */
export function konfirmasiCocok(input: string, diharapkan: string): boolean {
  return input.trim().toLowerCase() === diharapkan.trim().toLowerCase();
}

/** Ringkasan pemindahan siswa hasil `POST /semester/naik` untuk pesan sukses. */
export function ringkasanKenaikan(kenaikan: Record<string, number>): string {
  const bagian: string[] = [];
  if (kenaikan.DIPINDAH) bagian.push(`${kenaikan.DIPINDAH} siswa dipindahkan`);
  if (kenaikan.LULUS) bagian.push(`${kenaikan.LULUS} siswa diluluskan`);
  if (kenaikan.SUDAH) bagian.push(`${kenaikan.SUDAH} sudah diproses sebelumnya`);
  return bagian.length ? bagian.join(', ') : 'Tidak ada siswa aktif yang dipindahkan';
}
