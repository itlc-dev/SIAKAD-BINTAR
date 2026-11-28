import { ForbiddenException } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { REFRESH_TTL_DETIK } from './token.service';

export const NAMA_COOKIE_REFRESH = 'siakad_rt';
export const PATH_COOKIE_REFRESH = '/api/v1/auth';

/**
 * Parsing header `Cookie` tanpa dependency tambahan (`CLAUDE.md` §7.3 no. 13).
 * Mengembalikan nilai cookie `siakad_rt`, atau `undefined` bila tidak ada / rusak.
 */
export function bacaCookieRefresh(req: Pick<Request, 'headers'>): string | undefined {
  const mentah = req.headers.cookie;
  if (!mentah) return undefined;
  for (const bagian of mentah.split(';')) {
    const idx = bagian.indexOf('=');
    if (idx === -1) continue;
    const nama = bagian.slice(0, idx).trim();
    if (nama !== NAMA_COOKIE_REFRESH) continue;
    const nilai = bagian.slice(idx + 1).trim();
    if (!nilai) return undefined;
    try {
      return decodeURIComponent(nilai);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/**
 * Opsi cookie HttpOnly untuk SSO lintas subdomain.
 * - Produksi: `COOKIE_DOMAIN=.ypbinatarunajaya.sch.id`, `Secure=true`, `SameSite=Lax`.
 * - Lokal (`localhost`): `COOKIE_DOMAIN` kosong (domain di-omit agar browser menerima di `localhost`), `Secure=false`.
 */
export function opsiCookieRefresh(env: NodeJS.ProcessEnv = process.env): CookieOptions {
  const domain = env.COOKIE_DOMAIN?.trim();
  const secure = env.COOKIE_SECURE === 'true'
    ? true
    : env.COOKIE_SECURE === 'false'
      ? false
      : env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: PATH_COOKIE_REFRESH,
    secure,
    ...(domain ? { domain } : {}),
  };
}

export function pasangCookieRefresh(res: Response, token: string, env: NodeJS.ProcessEnv = process.env): void {
  res.cookie(NAMA_COOKIE_REFRESH, token, { ...opsiCookieRefresh(env), maxAge: REFRESH_TTL_DETIK * 1000 });
}

export function hapusCookieRefresh(res: Response, env: NodeJS.ProcessEnv = process.env): void {
  res.clearCookie(NAMA_COOKIE_REFRESH, opsiCookieRefresh(env));
}

export function daftarOriginDiizinkan(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function originDariRequest(req: Pick<Request, 'headers'>): string | null {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim()) return origin.trim().replace(/\/+$/, '');
  const referer = req.headers.referer;
  if (typeof referer === 'string' && referer.trim()) {
    try {
      return new URL(referer).origin;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Proteksi CSRF berlapis untuk endpoint mutasi auth yang membaca refresh token dari cookie (`/auth/refresh`, `/auth/logout`).
 * Bila `CORS_ORIGINS` terisi (atau di produksi), `Origin`/`Referer` wajib cocok dengan whitelist.
 */
export function validasiOriginCookie(req: Pick<Request, 'headers'>, env: NodeJS.ProcessEnv = process.env): void {
  const diizinkan = daftarOriginDiizinkan(env);
  const produksi = env.NODE_ENV === 'production';
  const origin = originDariRequest(req);

  if (!origin) {
    if (produksi) throw new ForbiddenException('Origin tidak diizinkan');
    return;
  }
  if (diizinkan.length === 0) {
    if (produksi) throw new ForbiddenException('Origin tidak diizinkan');
    return;
  }
  if (!diizinkan.includes(origin)) {
    throw new ForbiddenException('Origin tidak diizinkan');
  }
}
