import type { StatusAksesKartu } from '@siakad/shared-types';

/** Logika murni kartu ujian (tanpa React, supaya bisa diuji). Tabel transisi: API_AND_DB_LOGIC.md §3.1. */
export function labelStatusKartu(s: StatusAksesKartu): { teks: string; warna: 'success' | 'warning' | 'danger'; bisaCetak: boolean } {
  switch (s) {
    case 'REGULAR_UNLOCKED': return { teks: 'Kartu ujian bisa dicetak', warna: 'success', bisaCetak: true };
    case 'TEMPORARY_OVERRIDE': return { teks: 'Kartu sementara (dispensasi)', warna: 'warning', bisaCetak: true };
    case 'EXPIRED_OVERRIDE': return { teks: 'Dispensasi sudah berakhir', warna: 'danger', bisaCetak: false };
    default: return { teks: 'Belum bisa dicetak: masih ada tunggakan SPP', warna: 'danger', bisaCetak: false };
  }
}

/** Nama jenis ujian di kepala kartu. */
export function namaJenisUjian(jenis: string): string {
  const nama: Record<string, string> = { PTS: 'Penilaian Tengah Semester', PAS: 'Penilaian Akhir Semester', PAT: 'Penilaian Akhir Tahun' };
  return nama[jenis] ?? jenis;
}
