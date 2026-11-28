import type { Jenjang } from '@siakad/shared-types';

const TAG_TERLARANG_ISI = /<(script|iframe|object|embed|applet|form|textarea|select|button|svg|math|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const TAG_TERLARANG_TUNGGAL = /<\/?(script|iframe|object|embed|applet|form|input|textarea|select|button|base|meta|link|svg|math|noscript)\b[^>]*>/gi;
const ATRIBUT_EVENT = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const ATRIBUT_URL_BERBAHAYA = /\s+(href|src|action|xlink:href|formaction)\s*=\s*(?:"\s*(?:javascript|vbscript|data:text\/html|https?:\/\/|\/\/)[^"]*"|'\s*(?:javascript|vbscript|data:text\/html|https?:\/\/|\/\/)[^']*'|(?:\s*(?:javascript|vbscript|data:text\/html|https?:\/\/|\/\/)[^\s>]*))/gi;
const CSS_BERBAHAYA = /(?:expression\s*\(|@import\b|url\s*\(\s*['"]?\s*(?:https?:\/\/|\/\/|javascript:))/gi;

export function escapeHtml(teks: string): string {
  return teks
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sanitasi HTML template surat di sisi server (ADM-27, API_AND_DB_LOGIC §1.2):
 * - Menghapus tag berbahaya (`<script>`, `<iframe>`, `<object>`, `<embed>`, `<form>`, `<meta>`, `<link>`, `<base>`, `<svg>`).
 * - Menghapus seluruh event handler (`onclick`, `onerror`, dst.).
 * - Memblokir skema berbahaya (`javascript:`, `vbscript:`, `data:text/html`) serta sumber eksternal (`http://`, `https://`, `//`)
 *   karena `pdf-worker` merender HTML secara offline.
 */
export function sanitasiHtmlSurat(html: string): string {
  let hasil = html.split('\0').join('');
  let sebelumnya = '';
  // Iterasi hingga stabil untuk mencegah bypass bersarang (mis. `<scr<script>ipt>`).
  for (let i = 0; i < 4 && hasil !== sebelumnya; i++) {
    sebelumnya = hasil;
    hasil = hasil
      .replace(TAG_TERLARANG_ISI, '')
      .replace(TAG_TERLARANG_TUNGGAL, '')
      .replace(ATRIBUT_EVENT, '')
      .replace(ATRIBUT_URL_BERBAHAYA, '')
      .replace(CSS_BERBAHAYA, 'blocked(');
  }
  return hasil.trim();
}

/** Mengekstrak daftar nama placeholder unik `{{nama_variabel}}` dari HTML template. */
export function ekstrakPlaceholder(html: string): string[] {
  const hasil = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    if (m[1]) hasil.add(m[1]);
  }
  return [...hasil];
}

/** Merender template surat yang sudah disanitasi dengan escaping ketat pada setiap nilai variabel. */
export function renderKontenSurat(templateHtml: string, nilai: Readonly<Record<string, string>>): string {
  const bersih = sanitasiHtmlSurat(templateHtml);
  return bersih.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_all, kunci: string) => escapeHtml(nilai[kunci] ?? ''));
}

export interface DataPdfSurat {
  jenjang: Jenjang;
  sekolah: string;
  alamat: string;
  no_surat: string;
  jenis_surat: string;
  konten_final: string;
  penanda_tangan: string;
  nip_penanda_tangan: string | null;
  tanggal_ttd: string;
  qr_data_url: string;
  tautan_verifikasi: string;
}

/**
 * Merakit dokumen HTML A4 lengkap siap render oleh `pdf-worker` (Chromium offline tanpa jaringan):
 * kop sekolah Yayasan Pendidikan Bina Taruna Medan, isi surat tersanitasi, blok tanda tangan Kepala Sekolah + QR verifikasi.
 */
export function bangunHtmlPdfSurat(d: DataPdfSurat): string {
  const kontenAman = sanitasiHtmlSurat(d.konten_final);
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(d.no_surat)}</title>
<style>
  @page { size: A4; margin: 18mm 20mm 20mm 20mm; }
  body { font-family: "Times New Roman", Times, Georgia, serif; color: #111827; font-size: 11.5pt; line-height: 1.55; margin: 0; }
  .kop { border-bottom: 3px double #1f2937; padding-bottom: 10px; margin-bottom: 18px; text-align: center; }
  .kop .yayasan { font-size: 11pt; font-weight: bold; letter-spacing: 0.6px; text-transform: uppercase; }
  .kop .sekolah { font-size: 15pt; font-weight: bold; letter-spacing: 0.4px; margin-top: 2px; text-transform: uppercase; }
  .kop .alamat { font-size: 9.5pt; color: #374151; margin-top: 3px; }
  .isi { min-height: 135mm; }
  .isi table { border-collapse: collapse; width: 100%; }
  .isi td, .isi th { vertical-align: top; padding: 2px 4px; }
  .ttd-wrap { margin-top: 24px; display: flex; justify-content: flex-end; page-break-inside: avoid; }
  .ttd-box { width: 72mm; text-align: left; }
  .ttd-tanggal { margin-bottom: 4px; }
  .ttd-jabatan { font-weight: bold; margin-bottom: 8px; }
  .ttd-qr { display: flex; align-items: center; gap: 10px; margin: 6px 0 8px 0; }
  .ttd-qr img { width: 24mm; height: 24mm; border: 1px solid #d1d5db; padding: 2px; }
  .ttd-qr-note { font-size: 8pt; color: #4b5563; line-height: 1.35; }
  .ttd-nama { font-weight: bold; text-decoration: underline; }
  .ttd-nip { font-size: 9.5pt; color: #374151; }
  .footer-verif { margin-top: 18px; border-top: 1px solid #e5e7eb; padding-top: 6px; font-size: 7.8pt; color: #6b7280; word-break: break-all; }
</style>
</head>
<body>
  <header class="kop">
    <div class="yayasan">Yayasan Pendidikan Bina Taruna Jaya</div>
    <div class="sekolah">${escapeHtml(d.sekolah)}</div>
    <div class="alamat">${escapeHtml(d.alamat)}</div>
  </header>
  <main class="isi">${kontenAman}</main>
  <section class="ttd-wrap">
    <div class="ttd-box">
      <div class="ttd-tanggal">Medan, ${escapeHtml(d.tanggal_ttd)}</div>
      <div class="ttd-jabatan">Kepala Sekolah</div>
      <div class="ttd-qr">
        <img src="${d.qr_data_url}" alt="QR Verifikasi Surat" />
        <div class="ttd-qr-note">Ditandatangani secara elektronik melalui SIAKAD Bina Taruna.<br/>Pindai QR untuk verifikasi keaslian.</div>
      </div>
      <div class="ttd-nama">${escapeHtml(d.penanda_tangan)}</div>
      ${d.nip_penanda_tangan ? `<div class="ttd-nip">NIP. ${escapeHtml(d.nip_penanda_tangan)}</div>` : ''}
    </div>
  </section>
  <footer class="footer-verif">
    Nomor Surat: ${escapeHtml(d.no_surat)} &middot; Verifikasi keaslian: ${escapeHtml(d.tautan_verifikasi)}
  </footer>
</body>
</html>`;
}
