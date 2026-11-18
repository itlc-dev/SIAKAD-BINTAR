import type { NextFunction, Request, Response } from 'express';
import { tautanHalamanVerifikasi } from './ttd.util';

/**
 * GAP-21, BUG-041: QR rapor yang sudah tercetak menunjuk ke `{PUBLIC_API_URL}/api/v1/verifikasi/{token}`. Pemindai QR membuka alamat itu di
 * peramban (meminta HTML), jadi permintaan seperti itu dialihkan (302) ke halaman publik PUB-05 `{PUBLIC_WEB_URL}/verifikasi/{token}`,
 * yang lalu memanggil endpoint yang sama sebagai JSON. Klien JSON (halaman PUB-05, curl, Swagger) tidak dialihkan.
 * Tanpa `PUBLIC_WEB_URL` tidak ada pengalihan (perilaku lama).
 */
export function alihkanVerifikasiHtml(req: Request, res: Response, next: NextFunction): void {
  const web = process.env.PUBLIC_WEB_URL?.trim();
  const param = req.params.token;
  const token = typeof param === 'string' ? param : req.path.split('/').filter(Boolean).pop();
  if (web && token && req.method === 'GET' && req.accepts(['json', 'html']) === 'html') {
    res.redirect(302, tautanHalamanVerifikasi(web, token));
    return;
  }
  next();
}
