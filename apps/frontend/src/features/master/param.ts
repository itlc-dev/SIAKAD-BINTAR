/**
 * Nama parameter pencarian pada GET daftar master. Semua endpoint daftar di backend (siswa, orang tua, guru, staf, ruangan,
 * kelas) memakai `q`, dan DTO-nya menolak nama lain dengan 400 (forbidNonWhitelisted). Jangan ganti default ini ke `search`.
 */
export const namaParamCari = (c: { paramCari?: string }): string => c.paramCari ?? 'q';
