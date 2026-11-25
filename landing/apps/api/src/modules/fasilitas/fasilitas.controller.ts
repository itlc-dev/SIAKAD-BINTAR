import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import type { CmsUserMe } from '@bintar-cms/types';
import { ok, paged } from '../../common/api-result';
import { CurrentUser, Roles } from '../../common/guards/auth.guard';
import { CreateFasilitasDto, FasilitasQueryDto, UpdateFasilitasDto } from './fasilitas.dto';
import { FasilitasService } from './fasilitas.service';

@Controller('fasilitas')
export class FasilitasController {
  constructor(private readonly service: FasilitasService) {}

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Get()
  async daftar(@Query() q: FasilitasQueryDto) {
    const { items, total } = await this.service.daftar(q);
    return paged(items, q.page ?? 1, q.limit ?? 20, total);
  }

  @Roles('SUPER_ADMIN', 'EDITOR')
  @Post()
  async buat(@Body() dto: CreateFasilitasDto, @CurrentUser() user: CmsUserMe) {
    return ok(await this.service.buat(dto, user), 'Fasilitas berhasil ditambahkan');
  }

  @Roles('SUPER_ADMIN', 'EDITOR')
  @Patch(':id')
  async ubah(@Param('id') id: string, @Body() dto: UpdateFasilitasDto, @CurrentUser() user: CmsUserMe) {
    return ok(await this.service.ubah(id, dto, user), 'Fasilitas berhasil diperbarui');
  }

  @Roles('SUPER_ADMIN', 'EDITOR')
  @Delete(':id')
  async hapus(@Param('id') id: string, @CurrentUser() user: CmsUserMe) {
    await this.service.hapus(id, user);
    return ok(null, 'Fasilitas berhasil dihapus');
  }
}
