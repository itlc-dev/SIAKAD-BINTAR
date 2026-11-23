import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import type { CmsUserMe } from '@bintar-cms/types';
import { ok, paged } from '../../common/api-result';
import { CurrentUser, Roles } from '../../common/guards/auth.guard';
import { CreateCmsUserDto, UpdateCmsUserDto, UsersQueryDto } from './users.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Roles('SUPER_ADMIN')
  @Get()
  async daftar(@Query() q: UsersQueryDto) {
    const { items, total } = await this.service.daftar(q);
    return paged(items, q.page ?? 1, q.limit ?? 20, total);
  }

  @Roles('SUPER_ADMIN')
  @Post()
  async buat(@Body() dto: CreateCmsUserDto) {
    return ok(await this.service.buat(dto), 'Pengguna berhasil ditambahkan');
  }

  @Roles('SUPER_ADMIN')
  @Patch(':id')
  async ubah(@Param('id') id: string, @Body() dto: UpdateCmsUserDto, @CurrentUser() user: CmsUserMe) {
    return ok(await this.service.ubah(id, dto, user), 'Pengguna berhasil diperbarui');
  }

  @Roles('SUPER_ADMIN')
  @Delete(':id')
  async hapus(@Param('id') id: string, @CurrentUser() user: CmsUserMe) {
    await this.service.hapus(id, user);
    return ok(null, 'Pengguna berhasil dihapus');
  }
}
