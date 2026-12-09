import { Controller, Get, Post } from '@nestjs/common';
import type { CmsUserMe } from '@bintar-cms/types';
import { ok } from '../../common/api-result';
import { CurrentUser, Roles } from '../../common/guards/auth.guard';
import { PublikasiService } from './publikasi.service';

@Controller('publikasi')
export class PublikasiController {
  constructor(private readonly service: PublikasiService) {}

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Get('status')
  async status() {
    return ok(await this.service.status());
  }

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Post('build')
  async build(@CurrentUser() user: CmsUserMe) {
    const hasil = await this.service.build(user);
    return ok(hasil, `Situs statis berhasil dipublikasikan (${hasil.jumlah_halaman} halaman)`);
  }
}
