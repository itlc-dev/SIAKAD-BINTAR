import { existsSync } from 'node:fs';

/** Lokasi peramban berbasis Chromium yang umum di Windows dan Linux, urut prioritas (Edge ikut Windows, jadi paling mungkin ada). */
export const KANDIDAT_PERAMBAN = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
];

/**
 * Peramban untuk Puppeteer. `PUPPETEER_EXECUTABLE_PATH` menang bila diisi. Bila kosong, dicari di lokasi umum, karena unduhan Chrome milik
 * Puppeteer tidak selalu ada di laptop dev dan galatnya ("Could not find Chrome") membuat PDF rapor macet PENDING tanpa petunjuk jelas.
 * Mengembalikan `undefined` bila tidak ada yang ditemukan (Puppeteer lalu memakai unduhannya sendiri, seperti di kontainer produksi).
 */
export function cariPeramban(env: string | undefined, ada: (p: string) => boolean = existsSync): string | undefined {
  const isi = env?.trim();
  if (isi) return isi;
  return KANDIDAT_PERAMBAN.find((p) => ada(p));
}
