import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import type { CmsUserMe } from '@bintar-cms/types';
import { ok } from '../../common/api-result';
import { CurrentUser, Roles } from '../../common/guards/auth.guard';
import { UpdateProgramDto } from './program.dto';
import { ProgramService } from './program.service';

@Controller('program')
export class ProgramController {
  constructor(private readonly service: ProgramService) {}

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Get()
  async daftar(@CurrentUser() user: CmsUserMe) {
    return ok(await this.service.daftar(user));
  }

  @Roles('SUPER_ADMIN', 'EDITOR', 'OPERATOR_JENJANG')
  @Get(':slug')
  async detail(@Param('slug') slug: string, @CurrentUser() user: CmsUserMe) {
    return ok(await this.service.detail(slug, user));
  }

  @Roles('SUPER_ADMIN', 'OPERATOR_JENJANG')
  @Patch(':slug')
  async ubah(
    @Param('slug') slug: string,
    @Body() dto: UpdateProgramDto,
    @CurrentUser() user: CmsUserMe,
  ) {
    return ok(await this.service.ubah(slug, dto, user), 'Program jenjang berhasil disimpan');
  }
}
