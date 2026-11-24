/**
 * BUG-048: di Windows/Docker Desktop, `localhost` di-resolve ke `::1` (IPv6) lebih dulu. Port PostgreSQL hanya dipublikasikan
 * di IPv4, jadi tiap koneksi baru menunggu ±2 detik sebelum jatuh ke 127.0.0.1. Dengan batas tunggu transaksi Prisma 2 detik
 * (`maxWait`), permintaan pertama sesudah pool kosong gagal `P2028`. Nama host `localhost` dipetakan ke 127.0.0.1; host lain
 * (nama service Docker, IP, domain produksi) tidak disentuh.
 */
export function normalisasiHostLokal(urlDb: string): string {
  const url = new URL(urlDb);
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
  return url.toString();
}

/** Membaca batas koneksi pool Prisma dari env (bilangan bulat 1..maks). Kosong/tidak sah jatuh ke bawaan. */
export function bacaUkuranPool(nilai: string | undefined, bawaan: number, maks: number): number {
  const teks = nilai?.trim();
  if (!teks) return bawaan;
  const n = Number(teks);
  if (!Number.isInteger(n) || n < 1) return bawaan;
  return Math.min(n, maks);
}
