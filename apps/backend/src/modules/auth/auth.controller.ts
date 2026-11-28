import { BadRequestException, Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Authenticated, BolehSandiBelumDiganti, CurrentUser, Public, type AuthUser } from '../../common/guards/access';
import { ok } from '../../common/api-result';
import { ApiEnvelope, SKEMA_BEARER } from '../../common/swagger';
import { GantiSandiDto, LoginDto, RefreshDto } from './auth.dto';
import { AuthMeDoc, LoginResponseDoc, TokenPairDoc } from './auth.swagger';
import { AuthService } from './auth.service';
import { bacaCookieRefresh, hapusCookieRefresh, pasangCookieRefresh, validasiOriginCookie } from './cookie-sesi';

/** Route yayasan: tanpa @JenjangScope(), jadi tidak butuh X-Jenjang. */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @ApiOperation({
    summary: 'Login dengan username dan password',
    description: 'SQL: users, user_roles, user_jenjang_access, refresh_tokens. Publik. Dibatasi 5 percobaan per menit per IP+username (429). '
      + 'Menyetel HttpOnly cookie siakad_rt lintas subdomain untuk klien web SSO sekaligus mengembalikan pasangan token untuk mobile.',
  })
  @ApiEnvelope({ data: LoginResponseDoc, description: 'Login berhasil' })
  @Public() @Post('login') @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const hasil = await this.auth.login(dto.username, dto.password, req.ip, req.header('user-agent'));
    pasangCookieRefresh(res, hasil.refresh_token);
    return ok(hasil, 'Login berhasil');
  }

  @ApiOperation({
    summary: 'Tukar refresh token dengan pasangan token baru',
    description: 'SQL: refresh_tokens, users. Publik. Menerima refresh_token dari JSON body (mobile) atau HttpOnly cookie siakad_rt (web SSO). '
      + 'Refresh token dirotasi; memakai token lama sekali lagi mencabut seluruh sesi user.',
  })
  @ApiEnvelope({ data: TokenPairDoc })
  @Public() @Post('refresh') @HttpCode(200)
  async refresh(@Body() dto: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const dariBody = dto.refresh_token;
    const dariCookie = !dariBody ? bacaCookieRefresh(req) : undefined;
    if (!dariBody && dariCookie) validasiOriginCookie(req);

    const token = dariBody ?? dariCookie;
    if (!token || token.length < 20 || token.length > 200) {
      if (dariCookie) hapusCookieRefresh(res);
      throw new BadRequestException([{ field: 'refresh_token', message: 'refresh_token wajib diisi' }]);
    }

    try {
      const hasil = await this.auth.refresh(token, req.header('user-agent'), { dariCookie: !dariBody });
      pasangCookieRefresh(res, hasil.refresh_token);
      return ok(hasil);
    } catch (err) {
      if (!dariBody && err instanceof UnauthorizedException) {
        const body = err.getResponse() as { kode?: string } | string;
        if (typeof body === 'string' || body.kode !== 'TOKEN_SEDANG_DIROTASI') hapusCookieRefresh(res);
      }
      throw err;
    }
  }

  @ApiOperation({
    summary: 'Logout: cabut refresh token dan hapus cookie SSO',
    description: 'SQL: refresh_tokens (is_revoked). Semua user yang sudah login (@Authenticated, tanpa X-Jenjang).',
  })
  @ApiBearerAuth(SKEMA_BEARER)
  @ApiEnvelope({ description: 'Logout berhasil' })
  @Authenticated() @BolehSandiBelumDiganti() @Post('logout') @HttpCode(200)
  async logout(@Body() dto: RefreshDto, @CurrentUser() user: AuthUser, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const dariBody = dto.refresh_token;
    const dariCookie = !dariBody ? bacaCookieRefresh(req) : undefined;
    if (!dariBody && dariCookie) validasiOriginCookie(req);

    const token = dariBody ?? dariCookie;
    if (token) await this.auth.logout(user.sub, token);
    hapusCookieRefresh(res);
    return ok(null, 'Logout berhasil');
  }

  @ApiOperation({
    summary: 'Profil user yang sedang login',
    description: 'SQL: users, user_roles, user_jenjang_access. Semua user yang sudah login (@Authenticated, tanpa X-Jenjang).',
  })
  @ApiBearerAuth(SKEMA_BEARER)
  @ApiEnvelope({ data: AuthMeDoc })
  @Authenticated() @BolehSandiBelumDiganti() @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    return ok(await this.auth.me(user.sub));
  }

  @ApiOperation({
    summary: 'POST /auth/me/foto (multipart)',
    description: 'SQL: users (avatar_url), storage_objects (schema_yayasan). Foto profil user yang sedang login (JPEG atau PNG, maks 10 MB). '
      + 'Foto lama ditandai ORPHANED. Penyimpanan: disk VPS 2 (BERKAS_DIR); 503 bila belum dikonfigurasi.',
  })
  @ApiBearerAuth(SKEMA_BEARER)
  @ApiConsumes('multipart/form-data')
  @Authenticated() @Post('me/foto')
  async unggahFoto(@Req() req: Request, @CurrentUser() user: AuthUser) {
    return ok(await this.auth.unggahFoto(req, user.sub), 'Foto profil diperbarui');
  }

  @ApiOperation({
    summary: 'GET /auth/me/foto (unduh)',
    description: 'SQL: users, storage_objects (schema_yayasan). Foto profil user yang sedang login, dialirkan apa adanya (bukan envelope JSON). 404 bila belum ada.',
  })
  @ApiBearerAuth(SKEMA_BEARER)
  @Authenticated() @Get('me/foto')
  bukaFoto(@CurrentUser() user: AuthUser) {
    return this.auth.bukaFoto(user.sub);
  }

  @ApiOperation({
    summary: 'Ganti kata sandi (aktivasi akun)',
    description: 'SQL: users (password_hash, activated_at), refresh_tokens. Semua user yang sudah login, termasuk token terbatas akun '
      + 'belum aktif. Sandi baru minimal 8 karakter, bukan sandi lama, NISN, atau tanggal lahir ddMMyyyy (422 per field). '
      + 'Berhasil: activated_at diisi, semua refresh token dicabut, pasangan token baru tanpa pembatasan.',
  })
  @ApiBearerAuth(SKEMA_BEARER)
  @ApiEnvelope({ data: LoginResponseDoc, description: 'Kata sandi diganti' })
  @Authenticated() @BolehSandiBelumDiganti() @Post('ganti-sandi') @HttpCode(200)
  async gantiSandi(@Body() dto: GantiSandiDto, @CurrentUser() user: AuthUser, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const hasil = await this.auth.gantiSandi(user.sub, dto.sandi_lama, dto.sandi_baru, req.header('user-agent'));
    pasangCookieRefresh(res, hasil.refresh_token);
    return ok(hasil, 'Kata sandi berhasil diganti');
  }
}
