import type { NextFunction, Request, Response } from 'express';
import { alihkanVerifikasiHtml } from './alihkan-verifikasi.middleware';

describe('alihkanVerifikasiHtml (GAP-21)', () => {
  const lama = process.env.PUBLIC_WEB_URL;
  afterEach(() => { if (lama === undefined) delete process.env.PUBLIC_WEB_URL; else process.env.PUBLIC_WEB_URL = lama; });

  const jalankan = (jenis: 'json' | 'html' | false) => {
    let alih: unknown = null;
    let lanjut = false;
    const req = { method: 'GET', params: { token: 'id.hmac' }, path: '/id.hmac', accepts: () => jenis } as unknown as Request;
    const res = { redirect: (s: number, u: string) => { alih = [s, u]; } } as unknown as Response;
    alihkanVerifikasiHtml(req, res, (() => { lanjut = true; }) as NextFunction);
    return { alih, lanjut };
  };

  it('peramban (HTML) dialihkan ke halaman PUB-05', () => {
    process.env.PUBLIC_WEB_URL = 'https://admin.contoh.sch.id';
    expect(jalankan('html')).toEqual({ alih: [302, 'https://admin.contoh.sch.id/verifikasi/id.hmac'], lanjut: false });
  });

  it('klien JSON tidak dialihkan; tanpa PUBLIC_WEB_URL tidak dialihkan', () => {
    process.env.PUBLIC_WEB_URL = 'https://admin.contoh.sch.id';
    expect(jalankan('json')).toEqual({ alih: null, lanjut: true });
    delete process.env.PUBLIC_WEB_URL;
    expect(jalankan('html')).toEqual({ alih: null, lanjut: true });
  });
});
