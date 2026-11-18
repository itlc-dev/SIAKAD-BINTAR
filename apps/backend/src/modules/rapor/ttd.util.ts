import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Tanda tangan QR rapor (API_AND_DB_LOGIC.md §4.3). HMAC menandatangani IDENTITAS record, bukan byte PDF: QR bagian dari PDF, jadi hash PDF
 * baru diketahui setelah QR tercetak. SHA-256 file disimpan terpisah (`storage_objects.sha256_hash`) untuk mendeteksi perubahan file.
 *
 *   HMAC = HMAC-SHA256(HMAC_SIGNATURE_SECRET, "{jenjang}|{modul}|{id_record}|{id_storage}")
 *   QR   = {PUBLIC_API_URL}/api/v1/verifikasi/{id_storage}.{HMAC}
 *
 * Rahasia dibaca saat dipakai (bukan saat modul dimuat) supaya tes dan proses tanpa rahasia tidak gagal di impor.
 */
export function bacaRahasiaTtd(env: NodeJS.ProcessEnv = process.env): string {
  const rahasia = env.HMAC_SIGNATURE_SECRET?.trim();
  if (!rahasia) throw new Error('HMAC_SIGNATURE_SECRET belum diisi (.env)');
  return rahasia;
}

export function signTtd(jenjang: string, modul: string, idRecord: string, idStorage: string, rahasia: string = bacaRahasiaTtd()): string {
  return createHmac('sha256', rahasia).update([jenjang.toUpperCase(), modul, idRecord, idStorage].join('|')).digest('hex');
}

export function verifyTtd(hmac: string, jenjang: string, modul: string, idRecord: string, idStorage: string, rahasia: string = bacaRahasiaTtd()): boolean {
  if (!/^[0-9a-f]{64}$/i.test(hmac)) return false;
  const harapan = Buffer.from(signTtd(jenjang, modul, idRecord, idStorage, rahasia), 'hex');
  const aktual = Buffer.from(hmac, 'hex');
  return aktual.length === harapan.length && timingSafeEqual(aktual, harapan);
}

/** Isi QR: tautan verifikasi publik. `idStorage` ikut di tautan karena PUB-05 mencari `storage_objects` lewat id itu. */
export function tautanVerifikasi(baseUrl: string, idStorage: string, hmac: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/api/v1/verifikasi/${idStorage}.${hmac}`;
}

/**
 * Isi QR bila halaman publik tersedia (GAP-21, BUG-041): `{PUBLIC_WEB_URL}/verifikasi/{token}` (PUB-05), sehingga pemindai melihat halaman,
 * bukan JSON. `token` boleh berupa `{id_storage}.{hmac}` utuh dari route lama.
 */
export function tautanHalamanVerifikasi(webUrl: string, token: string): string {
  return `${webUrl.replace(/\/+$/, '')}/verifikasi/${encodeURIComponent(token)}`;
}

/** Memecah `{id_storage}.{hmac}` dari parameter route. Null bila bentuknya tidak sah. */
export function uraiToken(token: string): { idStorage: string; hmac: string } | null {
  const m = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9a-f]{64})$/i.exec(token);
  return m ? { idStorage: m[1]!, hmac: m[2]! } : null;
}
