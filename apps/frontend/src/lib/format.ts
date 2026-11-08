/** Format tampilan (PLAN frontend §7.2-7.3). Nilai kirim ke API tetap `YYYY-MM-DD` dan angka polos. */

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** `2026-07-13` → `13 Juli 2026`. Teks kosong atau tidak valid dikembalikan apa adanya (atau "-"). */
export function tanggalIndonesia(iso: string | null | undefined): string {
  if (!iso) return '-';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const bulan = BULAN[Number(m[2]) - 1];
  return bulan ? `${Number(m[3])} ${bulan} ${m[1]}` : iso;
}

/** `1500000` → `1.500.000`. */
export const angkaIndonesia = (n: number): string => new Intl.NumberFormat('id-ID').format(n);

/** Tanggal hari ini `YYYY-MM-DD` menurut zona waktu lokal browser (bukan UTC). */
export function hariIni(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
