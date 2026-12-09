export interface PetaLokasi {
  embedUrl: string;
  openUrl: string;
}

const HOST_TAUTAN_PENDEK = new Set(['maps.app.goo.gl', 'goo.gl', 'g.co']);
const PETA_DEFAULT_SHARE_URL = 'https://maps.app.goo.gl/e5EGvTbeK5DwYzcR6';
const PETA_DEFAULT_EMBED_URL = 'https://www.google.com/maps?q=3.7029396,98.6587225&hl=id&z=17&output=embed';

function embedDariKoordinat(lat: string, lng: string): string {
  return `https://www.google.com/maps?q=${lat},${lng}&hl=id&z=17&output=embed`;
}

function embedDariKueri(kueri: string): string {
  return `https://www.google.com/maps?q=${encodeURIComponent(kueri)}&hl=id&z=16&output=embed`;
}

/** Admin kadang menempel seluruh kode <iframe> dari Google Maps: ambil atribut src-nya. */
function ekstrakSrcIframe(raw: string): string {
  const m = raw.match(/<iframe[^>]*\ssrc\s*=\s*["']([^"']+)["']/i);
  return m ? m[1].replace(/&amp;/g, '&') : raw;
}

function bersihkanNama(segmen: string): string {
  try {
    return decodeURIComponent(segmen.replace(/\+/g, ' ')).trim();
  } catch {
    return segmen.replace(/\+/g, ' ').trim();
  }
}

/** Mengubah URL Google Maps apa pun (panjang, ?q=, place/, data=!3d!4d, embed) menjadi URL embed. */
function embedDariUrl(url: string): string {
  if (/\/maps\/embed|output=embed/i.test(url)) return url;

  const at = url.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (at) return embedDariKoordinat(at[1], at[2]);

  const data = url.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (data) return embedDariKoordinat(data[1], data[2]);

  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    parsed = null;
  }
  if (!parsed) return '';

  for (const kunci of ['q', 'query', 'll', 'destination']) {
    const nilai = parsed.searchParams.get(kunci)?.trim();
    if (!nilai) continue;
    const koordinat = nilai.match(/^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/);
    return koordinat ? embedDariKoordinat(koordinat[1], koordinat[2]) : embedDariKueri(nilai);
  }

  const place = parsed.pathname.match(/\/maps\/(?:place|search)\/([^/]+)/i);
  if (place) {
    const nama = bersihkanNama(place[1]);
    if (nama) return embedDariKueri(nama);
  }
  return '';
}

export function adalahTautanPendek(raw: string | null | undefined): boolean {
  const teks = raw?.trim();
  if (!teks) return false;
  try {
    return HOST_TAUTAN_PENDEK.has(new URL(ekstrakSrcIframe(teks)).hostname);
  } catch {
    return false;
  }
}

/**
 * Mengikuti pengalihan tautan pendek (maps.app.goo.gl) sampai URL panjangnya agar koordinat/nama tempat
 * bisa dibaca. Hanya host Google tertentu yang diikuti. Gagal => null (peta tetap tampil lewat fallback).
 */
export async function selesaikanTautanPendek(raw: string | null | undefined): Promise<string | null> {
  const teks = raw?.trim();
  if (!teks || !adalahTautanPendek(teks)) return null;
  try {
    const res = await fetch(ekstrakSrcIframe(teks), {
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BintarCMS/1.0)', 'Accept-Language': 'id' },
    });
    let akhir = res.url;
    const host = new URL(akhir).hostname;
    if (host === 'consent.google.com') {
      const lanjut = new URL(akhir).searchParams.get('continue');
      if (lanjut) akhir = lanjut;
    }
    return akhir || null;
  } catch {
    return null;
  }
}

/**
 * @param rawUrl     Isi kolom peta di CMS (tautan asli, dipakai untuk tombol "Buka di Google Maps").
 * @param urlTerurai Hasil menyelesaikan tautan pendek (opsional), dipakai untuk membaca koordinat/nama tempat.
 */
export function resolvePetaLokasi(rawUrl: string | null | undefined, urlTerurai?: string | null): PetaLokasi | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;
  const sumber = ekstrakSrcIframe(trimmed).trim();
  if (!/^https?:\/\//i.test(sumber)) return null;
  if (sumber === PETA_DEFAULT_SHARE_URL) {
    return { embedUrl: PETA_DEFAULT_EMBED_URL, openUrl: PETA_DEFAULT_SHARE_URL };
  }
  const embedUrl = embedDariUrl(sumber) || (urlTerurai ? embedDariUrl(urlTerurai) : '');
  const openUrl = /\/maps\/embed|output=embed/i.test(sumber)
    ? sumber.replace(/[?&]output=embed/i, '')
    : sumber;
  return { embedUrl, openUrl };
}
