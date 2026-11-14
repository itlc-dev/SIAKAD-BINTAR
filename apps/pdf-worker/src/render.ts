import type { Browser } from 'puppeteer';

/**
 * Merender HTML menjadi PDF A4 dengan satu halaman Chromium sekali pakai. Browser dipakai ulang antar job (peluncuran mahal),
 * halaman selalu ditutup. JavaScript dimatikan: HTML rapor statis (QR sudah gambar data URL), jadi data yang lolos escape pun tidak bisa
 * menjalankan skrip. Permintaan jaringan dibatalkan: rapor tidak memuat sumber luar.
 */
export async function renderPdf(browser: Browser, html: string): Promise<Uint8Array> {
  const page = await browser.newPage();
  try {
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith('data:') || url === 'about:blank') void req.continue();
      else void req.abort();
    });
    await page.setContent(html, { waitUntil: 'load', timeout: 30_000 });
    return await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, margin: { top: '0', right: '0', bottom: '0', left: '0' } });
  } finally {
    await page.close().catch(() => undefined);
  }
}
