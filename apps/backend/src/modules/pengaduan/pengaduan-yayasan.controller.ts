import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JENJANG_LIST, type Jenjang } from '@siakad/shared-types';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  CreateResponPengaduanDto,
  ListPengaduanYayasanQueryDto,
  UpdateStatusPengaduanDto,
} from './pengaduan.dto';
import { PengaduanService } from './pengaduan.service';

function parseJenjangParam(raw: string): Jenjang {
  const atas = raw.toUpperCase();
  if (!(JENJANG_LIST as readonly string[]).includes(atas)) {
    throw new BadRequestException(`Jenjang tidak valid: ${raw}`);
  }
  return atas as Jenjang;
}

/**
 * Route yayasan [Y] (tanpa @JenjangScope(), tanpa header X-Jenjang): khusus YAYASAN dan SUPER_ADMIN.
 * Didaftarkan SEBELUM PengaduanController di PengaduanModule agar `GET /pengaduan/yayasan`
 * selalu cocok sebelum `GET /pengaduan/:id`.
 */
@ApiTags('pengaduan')
@ApiBearerAuth(SKEMA_BEARER)
@Controller('pengaduan')
export class PengaduanYayasanController {
  constructor(private readonly pengaduan: PengaduanService) {}

  @ApiOperation({
    summary: 'GET /pengaduan/yayasan (daftarYayasan)',
    description: 'SQL: schema_<jenjang>.pengaduan, pengaduan_respon, guru; schema_yayasan.users. Daftar pengaduan tujuan YAYASAN lintas jenjang (YAY-10).',
  })
  @Roles('YAYASAN', 'SUPER_ADMIN')
  @Get('yayasan')
  daftarYayasan(@Query() q: ListPengaduanYayasanQueryDto) {
    return this.pengaduan.daftarYayasan(q);
  }

  @ApiOperation({
    summary: 'GET /pengaduan/yayasan/:jenjang/:id (detailYayasan)',
    description: 'SQL: schema_<jenjang>.pengaduan, pengaduan_respon, guru; schema_yayasan.users. Detail pengaduan tujuan YAYASAN pada jenjang tertentu tanpa header X-Jenjang.',
  })
  @Roles('YAYASAN', 'SUPER_ADMIN')
  @Get('yayasan/:jenjang/:id')
  detailYayasan(
    @Param('jenjang') jenjang: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.pengaduan.detailYayasan(parseJenjangParam(jenjang), id, user);
  }

  @ApiOperation({
    summary: 'POST /pengaduan/yayasan/:jenjang/:id/respon (tambahResponYayasan)',
    description: 'SQL: schema_<jenjang>.pengaduan, pengaduan_respon, guru. Balasan atau catatan internal oleh YAYASAN / SUPER_ADMIN.',
  })
  @Roles('YAYASAN', 'SUPER_ADMIN')
  @Post('yayasan/:jenjang/:id/respon')
  tambahResponYayasan(
    @Param('jenjang') jenjang: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateResponPengaduanDto,
    @CurrentUser() user: AuthUser,
    @Aktor() aktor: AktorDb,
  ) {
    return this.pengaduan.tambahResponYayasan(parseJenjangParam(jenjang), id, dto, user, aktor);
  }

  @ApiOperation({
    summary: 'PATCH /pengaduan/yayasan/:jenjang/:id/status (ubahStatusYayasan)',
    description: 'SQL: schema_<jenjang>.pengaduan, guru. Perbarui status/prioritas pengaduan tujuan YAYASAN oleh YAYASAN / SUPER_ADMIN.',
  })
  @Roles('YAYASAN', 'SUPER_ADMIN')
  @Patch('yayasan/:jenjang/:id/status')
  ubahStatusYayasan(
    @Param('jenjang') jenjang: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStatusPengaduanDto,
    @CurrentUser() user: AuthUser,
    @Aktor() aktor: AktorDb,
  ) {
    return this.pengaduan.ubahStatusYayasan(parseJenjangParam(jenjang), id, dto, user, aktor);
  }
}
