import { Body, Controller, Get, Patch } from '@nestjs/common';
import type { CmsUserMe } from '@bintar-cms/types';
import { ok } from '../../common/api-result';
import { CurrentUser, Roles } from '../../common/guards/auth.guard';
import { UpdatePengaturanDto } from './pengaturan.dto';
import { PengaturanService } from './pengaturan.service';

@Controller('pengaturan')
export class PengaturanController {
  constructor(private readonly service: PengaturanService) {}

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Get()
  async ambil() {
    return ok(await this.service.ambil());
  }

  @Roles('SUPER_ADMIN')
  @Patch()
  async ubah(@Body() dto: UpdatePengaturanDto, @CurrentUser() user: CmsUserMe) {
    return ok(await this.service.ubah(dto, user), 'Pengaturan sekolah berhasil disimpan');
  }
}
