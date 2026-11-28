import { ForbiddenException } from '@nestjs/common';
import {
  bacaCookieRefresh,
  hapusCookieRefresh,
  NAMA_COOKIE_REFRESH,
  opsiCookieRefresh,
  pasangCookieRefresh,
  PATH_COOKIE_REFRESH,
  validasiOriginCookie,
} from './cookie-sesi';

describe('cookie-sesi (SSO internal)', () => {
  it('membaca cookie siakad_rt dari header Cookie', () => {
    expect(bacaCookieRefresh({ headers: {} })).toBeUndefined();
    expect(bacaCookieRefresh({ headers: { cookie: 'lain=1; foo=bar' } })).toBeUndefined();
    expect(bacaCookieRefresh({ headers: { cookie: `lain=1; ${NAMA_COOKIE_REFRESH}=token_abc-123; z=9` } })).toBe('token_abc-123');
    expect(bacaCookieRefresh({ headers: { cookie: `${NAMA_COOKIE_REFRESH}=%E0%A4%A` } })).toBeUndefined();
  });

  it('menghasilkan opsi cookie produksi (Domain + Secure) dan dev (tanpa Domain, Secure false)', () => {
    expect(opsiCookieRefresh({ NODE_ENV: 'production', COOKIE_DOMAIN: '.ypbinatarunajaya.sch.id' })).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      path: PATH_COOKIE_REFRESH,
      secure: true,
      domain: '.ypbinatarunajaya.sch.id',
    });
    expect(opsiCookieRefresh({ NODE_ENV: 'development', COOKIE_DOMAIN: '' })).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      path: PATH_COOKIE_REFRESH,
      secure: false,
    });
    expect(opsiCookieRefresh({ NODE_ENV: 'development', COOKIE_SECURE: 'true' }).secure).toBe(true);
    expect(opsiCookieRefresh({ NODE_ENV: 'production', COOKIE_SECURE: 'false' }).secure).toBe(false);
  });

  it('pasangCookieRefresh dan hapusCookieRefresh meneruskan nama dan opsi ke Express Response', () => {
    const panggilanCookie: unknown[][] = [];
    const panggilanHapus: unknown[][] = [];
    const res = {
      cookie: (...a: unknown[]) => { panggilanCookie.push(a); },
      clearCookie: (...a: unknown[]) => { panggilanHapus.push(a); },
    } as never;
    const env = { NODE_ENV: 'production', COOKIE_DOMAIN: '.ypbinatarunajaya.sch.id' };
    pasangCookieRefresh(res, 'tok-123', env);
    expect(panggilanCookie).toHaveLength(1);
    expect(panggilanCookie[0][0]).toBe(NAMA_COOKIE_REFRESH);
    expect(panggilanCookie[0][1]).toBe('tok-123');
    expect(panggilanCookie[0][2]).toEqual(expect.objectContaining({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      domain: '.ypbinatarunajaya.sch.id',
      path: PATH_COOKIE_REFRESH,
    }));
    hapusCookieRefresh(res, env);
    expect(panggilanHapus).toHaveLength(1);
    expect(panggilanHapus[0][0]).toBe(NAMA_COOKIE_REFRESH);
    expect(panggilanHapus[0][1]).toEqual(expect.objectContaining({
      httpOnly: true,
      domain: '.ypbinatarunajaya.sch.id',
      path: PATH_COOKIE_REFRESH,
    }));
  });

  it('validasiOriginCookie menolak origin asing dan origin kosong di produksi', () => {
    const envProd = {
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://siakad.ypbinatarunajaya.sch.id, https://sma.ypbinatarunajaya.sch.id',
    };
    expect(() => validasiOriginCookie({ headers: { origin: 'https://siakad.ypbinatarunajaya.sch.id' } }, envProd)).not.toThrow();
    expect(() => validasiOriginCookie({ headers: { referer: 'https://sma.ypbinatarunajaya.sch.id/admin/siswa' } }, envProd)).not.toThrow();
    expect(() => validasiOriginCookie({ headers: { origin: 'https://evil.example' } }, envProd)).toThrow(ForbiddenException);
    expect(() => validasiOriginCookie({ headers: {} }, envProd)).toThrow(ForbiddenException);
    // Dev tanpa Origin (mis. Supertest) diperbolehkan, tetapi Origin asing tetap ditolak bila CORS_ORIGINS terisi.
    const envDev = { NODE_ENV: 'test', CORS_ORIGINS: 'http://localhost:5173' };
    expect(() => validasiOriginCookie({ headers: {} }, envDev)).not.toThrow();
    expect(() => validasiOriginCookie({ headers: { origin: 'http://localhost:5173' } }, envDev)).not.toThrow();
    expect(() => validasiOriginCookie({ headers: { origin: 'https://jahat.test' } }, envDev)).toThrow(ForbiddenException);
  });
});
