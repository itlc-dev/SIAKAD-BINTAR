import { UnauthorizedException } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { TokenService } from './token.service';

const payload = { sub: 'u-1', jenjang: ['SMKTR' as const], roles: [{ role: 'KASIR' as const, jenjang: 'SMKTR' as const }] };

describe('TokenService', () => {
  const svc = new TokenService();

  it('access token bisa diverifikasi dan membawa sub, jenjang, roles', () => {
    const { token, expires_in } = svc.signAccess(payload);
    expect(expires_in).toBe(900);
    expect(svc.verifyAccess(token)).toEqual({ ...payload, must_change_password: false });
  });

  it('menolak token yang ditandatangani rahasia lain', () => {
    const palsu = jwt.sign({ jenjang: [], roles: [] }, 'rahasia-lain-rahasia-lain-rahasia-lain-12', { subject: 'x' });
    expect(() => svc.verifyAccess(palsu)).toThrow(UnauthorizedException);
  });

  it('menolak token alg=none', () => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 'x', jenjang: [], roles: [], exp: 9999999999 })}.`;
    expect(() => svc.verifyAccess(none)).toThrow(UnauthorizedException);
  });

  it('menolak token kedaluwarsa', () => {
    const lama = jwt.sign({ jenjang: [], roles: [] }, process.env.JWT_ACCESS_SECRET!, { subject: 'x', expiresIn: -10 });
    expect(() => svc.verifyAccess(lama)).toThrow(UnauthorizedException);
  });

  it('menolak payload tanpa roles', () => {
    const tanpa = jwt.sign({ jenjang: [] }, process.env.JWT_ACCESS_SECRET!, { subject: 'x' });
    expect(() => svc.verifyAccess(tanpa)).toThrow(UnauthorizedException);
  });

  it('refresh token acak, panjang, dan hash-nya deterministik tetapi bukan token itu sendiri', () => {
    const a = svc.buatRefresh();
    const b = svc.buatRefresh();
    expect(a.token).not.toBe(b.token);
    expect(a.token.length).toBeGreaterThanOrEqual(64);
    expect(a.hash).toBe(svc.hashRefresh(a.token));
    expect(a.hash).not.toContain(a.token);
    expect(a.expires_at.getTime()).toBeGreaterThan(Date.now() + 6 * 86400_000);
  });

  it('gagal jelas bila rahasia terlalu pendek', () => {
    const lama = process.env.JWT_ACCESS_SECRET;
    process.env.JWT_ACCESS_SECRET = 'pendek';
    try {
      expect(() => svc.signAccess(payload)).toThrow(/JWT_ACCESS_SECRET/);
    } finally {
      process.env.JWT_ACCESS_SECRET = lama;
    }
  });
});
