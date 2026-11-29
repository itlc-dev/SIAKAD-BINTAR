// Token verifikasi dokumen (QR). Dua bentuk bertanda HMAC (`ttd.util.ts` di backend):
//   dokumen:  `<uuid>.<hmac 64 hex>`            (rapor, surat, ...)
//   kwitansi: `kw-<jenjang>-<uuid>.<hmac 64 hex>`
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const POLA_TOKEN = new RegExp(`^(?:${UUID}|kw-[a-z]+-${UUID})\.[0-9a-f]{64}$`, 'i');

export const tokenSah = (token: string): boolean => POLA_TOKEN.test(token);

/**
 * Mengambil token dari isian pengguna: token mentah, atau tautan yang memuat `/verifikasi/<token>` (hasil salin dari QR atau
 * pesan). Mengembalikan `null` bila tidak ada token yang bentuknya sah, sehingga isian acak tidak diteruskan ke server.
 */
export function ekstrakToken(isian: string): string | null {
  const t = isian.trim();
  if (!t) return null;
  const cocok = /\/verifikasi\/([^/?#\s]+)/i.exec(t);
  let kandidat = cocok?.[1] ?? t;
  try {
    kandidat = decodeURIComponent(kandidat);
  } catch {
    return null;
  }
  return tokenSah(kandidat) ? kandidat : null;
}
