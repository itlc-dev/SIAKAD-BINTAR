import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import type { CmsUserMe } from '@bintar-cms/types';
import type { Request } from 'express';
import { ok } from '../../common/api-result';
import { CurrentUser, Public, Roles } from '../../common/guards/auth.guard';
import { GantiSandiDto, LoginDto, RefreshDto } from './auth.dto';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    const data = await this.auth.login(dto, req.ip ?? 'unknown');
    return ok(data, 'Login berhasil');
  }

  @Public()
  @Post('refresh')
  async refresh(@Body() dto: RefreshDto) {
    const data = await this.auth.refresh(dto.refresh_token);
    return ok(data, 'Token diperbarui');
  }

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Post('logout')
  async logout(@Body() dto: RefreshDto) {
    await this.auth.logout(dto.refresh_token);
    return ok(null, 'Logout berhasil');
  }

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Get('me')
  async me(@CurrentUser() user: CmsUserMe) {
    return ok(await this.auth.me(user.id));
  }

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Post('ganti-sandi')
  async gantiSandi(@CurrentUser() user: CmsUserMe, @Body() dto: GantiSandiDto) {
    await this.auth.gantiSandi(user.id, dto);
    return ok(null, 'Kata sandi berhasil diubah');
  }
}
