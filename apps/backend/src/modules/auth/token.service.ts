import { createHmac, randomBytes } from 'node:crypto';
import { Injectable, InternalServerErrorException, UnauthorizedException } from '@nestjs/common';
import type { AccessTokenPayload } from '@siakad/shared-types';
import jwt from 'jsonwebtoken';

export const ACCESS_TTL_DETIK = 15 * 60;
export const REFRESH_TTL_DETIK = 7 * 24 * 60 * 60;

function rahasia(nama: 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET'): string {
  const nilai = process.env[nama];
  // Dibaca saat dipakai (bukan saat boot) supaya test tanpa auth tetap jalan. validateEnv mewajibkannya di produksi.
  if (!nilai || nilai.length < 32) throw new InternalServerErrorException(`${nama} belum diisi (minimal 32 karakter)`);
  return nilai;
}

@Injectable()
export class TokenService {
  signAccess(payload: AccessTokenPayload): { token: string; expires_in: number } {
    const token = jwt.sign(
      // Klaim `must_change_password` hanya ditulis bila true, jadi token biasa tidak berubah bentuk.
      { jenjang: payload.jenjang, roles: payload.roles, ...(payload.must_change_password ? { must_change_password: true } : {}) },
      rahasia('JWT_ACCESS_SECRET'),
      { algorithm: 'HS256', subject: payload.sub, expiresIn: ACCESS_TTL_DETIK },
    );
    return { token, expires_in: ACCESS_TTL_DETIK };
  }

  verifyAccess(token: string): AccessTokenPayload {
    const secret = rahasia('JWT_ACCESS_SECRET');
    try {
      const d = jwt.verify(token, secret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
      if (typeof d.sub !== 'string' || !Array.isArray(d.jenjang) || !Array.isArray(d.roles)) throw new Error('payload');
      return { sub: d.sub, jenjang: d.jenjang, roles: d.roles, must_change_password: d.must_change_password === true };
    } catch {
      throw new UnauthorizedException('Token tidak valid atau kedaluwarsa');
    }
  }

  /** Refresh token buram (bukan JWT). Di DB hanya disimpan HMAC-nya, jadi kebocoran tabel tidak membocorkan token. */
  buatRefresh(): { token: string; hash: string; expires_at: Date } {
    const token = randomBytes(48).toString('base64url');
    return { token, hash: this.hashRefresh(token), expires_at: new Date(Date.now() + REFRESH_TTL_DETIK * 1000) };
  }

  hashRefresh(token: string): string {
    return createHmac('sha256', rahasia('JWT_REFRESH_SECRET')).update(token).digest('hex');
  }
}
