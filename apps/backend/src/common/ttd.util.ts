import { createHmac, timingSafeEqual } from 'node:crypto';
import { JENJANG_LIST, type Jenjang } from '@siakad/shared-types';

/**
 * Tanda tangan QR dokumen resmi (API_AND_DB_LOGIC.md §4.3, F5-07 rapor, PRM-04 kwitansi).
 * HMAC menandatangani IDENTITAS record (`{jenjang}|{modul}|{id_record}|{id_storage}`).
 * Dipindahkan ke `common/` agar bisa dipakai lintas modul (`rapor` dan `keuangan`) sesuai LP-06.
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

/** Isi QR: tautan verifikasi publik API lama (`{baseUrl}/api/v1/verifikasi/{id_storage}.{hmac}`). */
export function tautanVerifikasi(baseUrl: string, idStorage: string, hmac: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/api/v1/verifikasi/${idStorage}.${hmac}`;
}

/**
 * Isi QR bila halaman publik tersedia (GAP-21, BUG-041, PRM-04): `{PUBLIC_WEB_URL}/verifikasi/{token}` (PUB-05).
 */
export function tautanHalamanVerifikasi(webUrl: string, token: string): string {
  return `${webUrl.replace(/\/+$/, '')}/verifikasi/${encodeURIComponent(token)}`;
}

/** Memecah `{id_storage}.{hmac}` dari parameter route (rapor). Null bila bentuknya tidak sah. */
export function uraiToken(token: string): { idStorage: string; hmac: string } | null {
  const m = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9a-f]{64})$/i.exec(token);
  return m ? { idStorage: m[1]!, hmac: m[2]! } : null;
}

/** Membuat token verifikasi kwitansi pembayaran (PRM-04): `kw-{jenjang}-{id_pembayaran}.{hmac}`. */
export function buatTokenKwitansi(jenjang: Jenjang, idPembayaran: string, rahasia: string = bacaRahasiaTtd()): string {
  const hmac = signTtd(jenjang, 'KWITANSI', idPembayaran, idPembayaran, rahasia);
  return `kw-${jenjang.toLowerCase()}-${idPembayaran}.${hmac}`;
}

/** Memecah token kwitansi `kw-{jenjang}-{id_pembayaran}.{hmac}`. Null bila bukan format kwitansi atau jenjang tak dikenal. */
export function uraiTokenKwitansi(token: string): { jenjang: Jenjang; idPembayaran: string; hmac: string } | null {
  const m = /^kw-([a-z]+)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9a-f]{64})$/i.exec(token);
  if (!m) return null;
  const jenjang = m[1]!.toUpperCase() as Jenjang;
  if (!JENJANG_LIST.includes(jenjang)) return null;
  return { jenjang, idPembayaran: m[2]!, hmac: m[3]! };
}
