import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Authenticated, CurrentUser, Public, type AuthUser } from '../../common/guards/access';
import { ok } from '../../common/api-result';
import { ApiEnvelope, SKEMA_BEARER } from '../../common/swagger';
import { LoginDto, RefreshDto } from './auth.dto';
import { AuthMeDoc, LoginResponseDoc, TokenPairDoc } from './auth.swagger';
import { AuthService } from './auth.service';

/** Route yayasan: tanpa @JenjangScope(), jadi tidak butuh X-Jenjang. */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @ApiOperation({
    summary: 'Login dengan username dan password',
    description: 'SQL: users, user_roles, user_jenjang_access, refresh_tokens. Publik. Dibatasi 5 percobaan per menit per IP+username (429).',
  })
  @ApiEnvelope({ data: LoginResponseDoc, description: 'Login berhasil' })
  @Public() @Post('login') @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    return ok(await this.auth.login(dto.username, dto.password, req.ip, req.header('user-agent')), 'Login berhasil');
  }

  @ApiOperation({
    summary: 'Tukar refresh token dengan pasangan token baru',
    description: 'SQL: refresh_tokens, users. Publik. Refresh token dirotasi; memakai token lama sekali lagi mencabut seluruh sesi user.',
  })
  @ApiEnvelope({ data: TokenPairDoc })
  @Public() @Post('refresh') @HttpCode(200)
  async refresh(@Body() dto: RefreshDto, @Req() req: Request) {
    return ok(await this.auth.refresh(dto.refresh_token, req.header('user-agent')));
  }

  @ApiOperation({
    summary: 'Logout: cabut refresh token',
    description: 'SQL: refresh_tokens (is_revoked). Semua user yang sudah login (@Authenticated, tanpa X-Jenjang).',
  })
  @ApiBearerAuth(SKEMA_BEARER)
  @ApiEnvelope({ description: 'Logout berhasil' })
  @Authenticated() @Post('logout') @HttpCode(200)
  async logout(@Body() dto: RefreshDto, @CurrentUser() user: AuthUser) {
    await this.auth.logout(user.sub, dto.refresh_token);
    return ok(null, 'Logout berhasil');
  }

  @ApiOperation({
    summary: 'Profil user yang sedang login',
    description: 'SQL: users, user_roles, user_jenjang_access. Semua user yang sudah login (@Authenticated, tanpa X-Jenjang).',
  })
  @ApiBearerAuth(SKEMA_BEARER)
  @ApiEnvelope({ data: AuthMeDoc })
  @Authenticated() @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    return ok(await this.auth.me(user.sub));
  }
}
