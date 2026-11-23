import { createHash } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { CmsRole, CmsUserMe, JenjangSlug, LoginResponse } from '@bintar-cms/types';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../../prisma/prisma.service';
import type { GantiSandiDto, LoginDto } from './auth.dto';

interface RateEntry {
  count: number;
  resetAt: number;
}

@Injectable()
export class AuthService {
  private readonly percobaan = new Map<string, RateEntry>();

  constructor(private readonly prisma: PrismaService) {}

  private cekRateLimit(kunci: string): void {
    const now = Date.now();
    const cur = this.percobaan.get(kunci);
    if (cur && cur.resetAt > now) {
      if (cur.count >= 10) {
        throw new HttpException('Terlalu banyak percobaan login. Coba lagi dalam 1 menit.', HttpStatus.TOO_MANY_REQUESTS);
      }
      cur.count += 1;
      return;
    }
    this.percobaan.set(kunci, { count: 1, resetAt: now + 60_000 });
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private mapUser(u: {
    id: string;
    username: string;
    email: string;
    nama_lengkap: string;
    role: string;
    jenjang_slug: string | null;
    aktif: boolean;
  }): CmsUserMe {
    return {
      id: u.id,
      username: u.username,
      email: u.email,
      nama_lengkap: u.nama_lengkap,
      role: u.role as CmsRole,
      jenjang_slug: (u.jenjang_slug as JenjangSlug | null) ?? null,
      aktif: u.aktif,
    };
  }

  private signAccessToken(user: CmsUserMe): string {
    const secret = process.env.CMS_JWT_SECRET;
    if (!secret) throw new Error('CMS_JWT_SECRET belum dikonfigurasi');
    const exp = (process.env.CMS_JWT_EXPIRES_IN ?? '15m') as jwt.SignOptions['expiresIn'];
    return jwt.sign(
      {
        sub: user.id,
        username: user.username,
        email: user.email,
        nama_lengkap: user.nama_lengkap,
        role: user.role,
        jenjang_slug: user.jenjang_slug,
        aktif: user.aktif,
      },
      secret,
      { expiresIn: exp },
    );
  }

  private async issueTokenPair(user: CmsUserMe): Promise<LoginResponse> {
    const refreshSecret = process.env.CMS_JWT_REFRESH_SECRET;
    if (!refreshSecret) throw new Error('CMS_JWT_REFRESH_SECRET belum dikonfigurasi');
    const days = Number(process.env.CMS_JWT_REFRESH_DAYS ?? 7);

    const refreshToken = jwt.sign(
      { sub: user.id, tipe: 'cms_refresh', jti: createHash('sha256').update(`${user.id}-${Date.now()}-${Math.random()}`).digest('hex').slice(0, 16) },
      refreshSecret,
      { expiresIn: `${days}d` },
    );

    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    await this.prisma.cmsRefreshToken.create({
      data: {
        id_user: user.id,
        token_hash: this.hashToken(refreshToken),
        expires_at: expiresAt,
      },
    });

    return {
      access_token: this.signAccessToken(user),
      refresh_token: refreshToken,
      user,
    };
  }

  async login(dto: LoginDto, ip: string): Promise<LoginResponse> {
    const username = dto.username.trim();
    this.cekRateLimit(`${ip}:${username.toLowerCase()}`);

    const user = await this.prisma.cmsUser.findUnique({ where: { username } });
    if (!user || !user.aktif) {
      throw new UnauthorizedException('Username atau kata sandi salah');
    }
    const cocok = await bcrypt.compare(dto.password, user.password_hash);
    if (!cocok) {
      throw new UnauthorizedException('Username atau kata sandi salah');
    }
    return this.issueTokenPair(this.mapUser(user));
  }

  async refresh(refreshToken: string): Promise<LoginResponse> {
    const refreshSecret = process.env.CMS_JWT_REFRESH_SECRET;
    if (!refreshSecret) throw new UnauthorizedException('Konfigurasi token tidak tersedia');

    let payload: { sub: string; tipe?: string };
    try {
      payload = jwt.verify(refreshToken, refreshSecret) as { sub: string; tipe?: string };
    } catch {
      throw new UnauthorizedException('Refresh token tidak valid atau kedaluwarsa');
    }
    if (payload.tipe !== 'cms_refresh') {
      throw new UnauthorizedException('Refresh token tidak valid');
    }

    const tokenHash = this.hashToken(refreshToken);
    const existing = await this.prisma.cmsRefreshToken.findUnique({
      where: { token_hash: tokenHash },
      include: { user: true },
    });
    if (!existing || existing.revoked_at || existing.expires_at < new Date() || !existing.user.aktif) {
      throw new UnauthorizedException('Sesi telah berakhir, silakan login ulang');
    }

    await this.prisma.cmsRefreshToken.update({
      where: { id: existing.id },
      data: { revoked_at: new Date() },
    });

    return this.issueTokenPair(this.mapUser(existing.user));
  }

  async logout(refreshToken: string): Promise<void> {
    if (!refreshToken) return;
    await this.prisma.cmsRefreshToken.updateMany({
      where: { token_hash: this.hashToken(refreshToken), revoked_at: null },
      data: { revoked_at: new Date() },
    });
  }

  async me(idUser: string): Promise<CmsUserMe> {
    const user = await this.prisma.cmsUser.findUnique({ where: { id: idUser } });
    if (!user || !user.aktif) throw new UnauthorizedException('Akun tidak aktif');
    return this.mapUser(user);
  }

  async gantiSandi(idUser: string, dto: GantiSandiDto): Promise<void> {
    const user = await this.prisma.cmsUser.findUnique({ where: { id: idUser } });
    if (!user || !user.aktif) throw new UnauthorizedException('Akun tidak ditemukan');

    const cocok = await bcrypt.compare(dto.password_lama, user.password_hash);
    if (!cocok) throw new BadRequestException('Kata sandi lama tidak sesuai');
    if (dto.password_lama === dto.password_baru) {
      throw new BadRequestException('Kata sandi baru tidak boleh sama dengan kata sandi lama');
    }

    const hash = await bcrypt.hash(dto.password_baru, 10);
    await this.prisma.$transaction([
      this.prisma.cmsUser.update({ where: { id: idUser }, data: { password_hash: hash } }),
      this.prisma.cmsRefreshToken.updateMany({
        where: { id_user: idUser, revoked_at: null },
        data: { revoked_at: new Date() },
      }),
    ]);
  }
}
