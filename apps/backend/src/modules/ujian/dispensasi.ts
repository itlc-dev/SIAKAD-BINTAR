/** Selisih WIB (UTC+7, tanpa DST) terhadap UTC. */
const WIB_MS = 7 * 60 * 60 * 1000;

/** 00.00 WIB hari kalender WIB dari `t`, ditambah `tambahHari` hari. */
function awalHariWib(t: Date, tambahHari: number): Date {
  const w = new Date(t.getTime() + WIB_MS);
  return new Date(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() + tambahHari) - WIB_MS);
}

export interface BatasDispensasi {
  /** Batas akhir dispensasi (eksklusif: 00.00 WIB sehari setelah hari terakhir). */
  berlakuSampai: Date;
  /** Terpotong akhir hari terakhir periode ujian. */
  dipotongPeriode: boolean;
}

/**
 * Batas dispensasi kartu ujian (KSR-03, keputusan tim 2026-11-19: pilihan 1 sampai 7 hari, lalu diperpanjang).
 *
 * `hari` N = berlaku sampai AKHIR hari ke-N dengan hari ini (WIB) sebagai hari pertama: 1 = sampai 23.59 WIB hari ini, 7 = enam hari lagi.
 * Memakai akhir hari (bukan sekarang + N x 24 jam) supaya tidak pernah melewati batas `now() + maks_hari` yang diperiksa
 * `sp_override_kartu` (jam basis data bisa sedikit lebih awal dari jam aplikasi), dan supaya kasir dan siswa melihat tanggal, bukan jam.
 *
 * Dipotong akhir hari terakhir periode ujian (00.00 WIB sehari setelah `tgl_selesai`, sama dengan fungsi SQL). `tglSelesaiPeriode` adalah
 * tanggal kalender (kolom DATE, tengah malam UTC). Mengembalikan null bila periode ujian sudah berakhir: tidak ada lagi yang bisa diberi dispensasi.
 */
export function hitungBatasDispensasi(hari: number, sekarang: Date, tglSelesaiPeriode: Date): BatasDispensasi | null {
  const batasPeriode = new Date(
    Date.UTC(tglSelesaiPeriode.getUTCFullYear(), tglSelesaiPeriode.getUTCMonth(), tglSelesaiPeriode.getUTCDate() + 1) - WIB_MS,
  );
  const diminta = awalHariWib(sekarang, hari);
  const dipotong = diminta > batasPeriode;
  const sampai = dipotong ? batasPeriode : diminta;
  return sampai.getTime() <= sekarang.getTime() ? null : { berlakuSampai: sampai, dipotongPeriode: dipotong };
}
