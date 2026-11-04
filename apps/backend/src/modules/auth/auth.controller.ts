import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ROLE_LIST } from '@siakad/shared-types';
import type { Request } from 'express';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/guards/access';
import { ok } from '../../common/api-result';
import { LoginDto, RefreshDto } from './auth.dto';
import { AuthService } from './auth.service';

/** Route yayasan: tanpa @JenjangScope(), jadi tidak butuh X-Jenjang. */
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public() @Post('login') @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    return ok(await this.auth.login(dto.username, dto.password, req.ip, req.header('user-agent')), 'Login berhasil');
  }

  @Public() @Post('refresh') @HttpCode(200)
  async refresh(@Body() dto: RefreshDto, @Req() req: Request) {
    return ok(await this.auth.refresh(dto.refresh_token, req.header('user-agent')));
  }

  @Roles(...ROLE_LIST) @Post('logout') @HttpCode(200)
  async logout(@Body() dto: RefreshDto, @CurrentUser() user: AuthUser) {
    await this.auth.logout(user.sub, dto.refresh_token);
    return ok(null, 'Logout berhasil');
  }

  @Roles(...ROLE_LIST) @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    return ok(await this.auth.me(user.sub));
  }
}
