/** Tanggal kalender `YYYY-MM-DD` menjadi `Date` tengah malam UTC (kolom DATE tidak bergeser oleh zona waktu server). Null bila tidak ada di kalender. */
export function parseTanggal(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? dt : null;
}

const ZONA_WIB_MS = 7 * 3600 * 1000;

export const keTanggal = (d: Date): string => d.toISOString().slice(0, 10);

/** Tanggal hari ini menurut WIB (GMT+7) sebagai tengah malam UTC untuk kolom PostgreSQL DATE. */
export function hariIniWib(sekarang = new Date()): Date {
  const iso = new Date(sekarang.getTime() + ZONA_WIB_MS).toISOString().slice(0, 10);
  return parseTanggal(iso)!;
}

/** Galat unik Prisma (P2002) dari model, atau 23505 dari raw SQL (P2010). */
export function bentrokUnik(e: unknown): boolean {
  const x = e as { code?: string; meta?: { code?: string } };
  return x?.code === 'P2002' || (x?.code === 'P2010' && x.meta?.code === '23505');
}
