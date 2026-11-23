import { Controller, Delete, Get, Param, Post, Query, Req } from '@nestjs/common';
import type { CmsUserMe } from '@bintar-cms/types';
import type { Request } from 'express';
import { ok, paged } from '../../common/api-result';
import { CurrentUser, Roles } from '../../common/guards/auth.guard';
import { MediaQueryDto } from './media.dto';
import { MediaService } from './media.service';

@Controller('media')
export class MediaController {
  constructor(private readonly service: MediaService) {}

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Get()
  async daftar(@Query() q: MediaQueryDto) {
    const { items, total } = await this.service.daftar(q);
    return paged(items, q.page ?? 1, q.limit ?? 20, total);
  }

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Post('unggah')
  async unggah(@Req() req: Request, @CurrentUser() user: CmsUserMe) {
    return ok(await this.service.unggahDariRequest(req, user), 'Berkas berhasil diunggah');
  }

  @Roles('SUPER_ADMIN', 'EDITOR')
  @Delete(':id')
  async hapus(@Param('id') id: string) {
    await this.service.hapus(id);
    return ok(null, 'Berkas berhasil dihapus');
  }
}
