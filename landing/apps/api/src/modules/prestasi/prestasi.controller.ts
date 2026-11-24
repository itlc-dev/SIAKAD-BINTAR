import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import type { CmsUserMe } from '@bintar-cms/types';
import { ok, paged } from '../../common/api-result';
import { CurrentUser, Roles } from '../../common/guards/auth.guard';
import { CreatePrestasiDto, PrestasiQueryDto, UpdatePrestasiDto } from './prestasi.dto';
import { PrestasiService } from './prestasi.service';

@Controller('prestasi')
export class PrestasiController {
  constructor(private readonly service: PrestasiService) {}

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Get()
  async daftar(@Query() q: PrestasiQueryDto) {
    const { items, total } = await this.service.daftar(q);
    return paged(items, q.page ?? 1, q.limit ?? 20, total);
  }

  @Roles('SUPER_ADMIN', 'EDITOR')
  @Post()
  async buat(@Body() dto: CreatePrestasiDto, @CurrentUser() user: CmsUserMe) {
    return ok(await this.service.buat(dto, user), 'Prestasi berhasil ditambahkan');
  }

  @Roles('SUPER_ADMIN', 'EDITOR')
  @Patch(':id')
  async ubah(@Param('id') id: string, @Body() dto: UpdatePrestasiDto, @CurrentUser() user: CmsUserMe) {
    return ok(await this.service.ubah(id, dto, user), 'Prestasi berhasil diperbarui');
  }

  @Roles('SUPER_ADMIN', 'EDITOR')
  @Delete(':id')
  async hapus(@Param('id') id: string, @CurrentUser() user: CmsUserMe) {
    await this.service.hapus(id, user);
    return ok(null, 'Prestasi berhasil dihapus');
  }
}
