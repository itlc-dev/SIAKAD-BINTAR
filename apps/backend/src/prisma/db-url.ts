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

/**
 * Menyusun URL Prisma untuk satu schema (`schema_yayasan`, `schema_sd`, ..., `schema_demo`).
 * Jika `?pgbouncer=true` aktif, pathname database dipetakan ke alias per-schema di PgBouncer
 * (mis. `/siakad` -> `/siakad_sd`, `/siakad_demo`, `/siakad_yayasan`) agar setiap pool koneksi mengunci
 * `search_path` masing-masing tanpa risiko kebocoran lintas jenjang pada PostgreSQL 16 transaction pooling.
 */
export function urlUntukSchema(urlDb: string, schema: string, limit: number): string {
  const url = new URL(normalisasiHostLokal(urlDb));
  if (url.searchParams.get('pgbouncer') === 'true') {
    const dbDasar = url.pathname.replace(/^\/+/, '');
    const akhiran = schema.replace(/^schema_/, '');
    if (dbDasar && !dbDasar.endsWith(`_${akhiran}`)) {
      url.pathname = `/${dbDasar}_${akhiran}`;
    }
  }
  url.searchParams.set('schema', schema);
  url.searchParams.set('connection_limit', String(limit));
  url.searchParams.set('pool_timeout', '15');
  return url.toString();
}
