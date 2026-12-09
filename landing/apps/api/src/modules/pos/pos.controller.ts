import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import type { CmsUserMe } from '@bintar-cms/types';
import { ok, paged } from '../../common/api-result';
import { CurrentUser, Roles } from '../../common/guards/auth.guard';
import { CreatePosDto, PosQueryDto, UpdatePosDto } from './pos.dto';
import { PosService } from './pos.service';

@Controller('pos')
export class PosController {
  constructor(private readonly service: PosService) {}

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Get()
  async daftar(@Query() q: PosQueryDto) {
    const { items, total } = await this.service.daftar(q);
    return paged(items, q.page ?? 1, q.limit ?? 20, total);
  }

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Get(':id')
  async detail(@Param('id') id: string) {
    return ok(await this.service.detail(id));
  }

  @Roles('SUPER_ADMIN', 'EDITOR')
  @Post()
  async buat(@Body() dto: CreatePosDto, @CurrentUser() user: CmsUserMe) {
    return ok(await this.service.buat(dto, user), 'Pos berhasil ditambahkan');
  }

  @Roles('SUPER_ADMIN', 'EDITOR')
  @Patch(':id')
  async ubah(@Param('id') id: string, @Body() dto: UpdatePosDto, @CurrentUser() user: CmsUserMe) {
    return ok(await this.service.ubah(id, dto, user), 'Pos berhasil diperbarui');
  }

  @Roles('SUPER_ADMIN', 'EDITOR')
  @Delete(':id')
  async hapus(@Param('id') id: string, @CurrentUser() user: CmsUserMe) {
    await this.service.hapus(id, user);
    return ok(null, 'Pos berhasil dihapus');
  }
}
