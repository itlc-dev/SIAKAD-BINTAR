import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { Authenticated, CurrentUser, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { CreatePengumumanDto, ListPengumumanQueryDto, UpdatePengumumanDto } from './pengumuman.dto';
import { PengumumanService } from './pengumuman.service';

/** Route yayasan [Y] (tanpa @JenjangScope): Papan Pengumuman yayasan, unit jenjang, dan rombel (F5-21 / R13 / N10). */
@ApiTags('pengumuman')
@ApiBearerAuth(SKEMA_BEARER)
@Controller('pengumuman')
export class PengumumanController {
  constructor(private readonly svc: PengumumanService) {}

  @ApiOperation({
    summary: 'GET /pengumuman',
    description:
      'SQL: schema_yayasan.pengumuman (+ users); rombel/penempatan_siswa bila bertarget rombel. Semua user login membaca pengumuman aktif sesuai jenjang, peran, dan rombelnya; pengelola dapat memakai kelola=true.',
  })
  @Authenticated()
  @Get()
  list(@Query() q: ListPengumumanQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.list(q, user);
  }

  @ApiOperation({
    summary: 'GET /pengumuman/:id',
    description: 'SQL: schema_yayasan.pengumuman (+ users). Detail satu pengumuman sesuai cakupan jenjang, peran, dan status.',
  })
  @Authenticated()
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.svc.detail(id, user);
  }

  @ApiOperation({
    summary: 'POST /pengumuman',
    description:
      'SQL: schema_yayasan.pengumuman, schema_yayasan.audit_log; rombel (validasi opsional). SUPER_ADMIN mengelola pengumuman yayasan/unit; YAYASAN mengelola pengumuman tingkat yayasan; pengelola unit hanya untuk jenjangnya.',
  })
  @Roles('SUPER_ADMIN', 'YAYASAN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU')
  @Post()
  buat(@Body() dto: CreatePengumumanDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.buat(dto, user, aktor);
  }

  @ApiOperation({
    summary: 'PATCH /pengumuman/:id',
    description: 'SQL: schema_yayasan.pengumuman, schema_yayasan.audit_log. Memperbarui isi, penyematan, status, atau target pengumuman.',
  })
  @Roles('SUPER_ADMIN', 'YAYASAN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU')
  @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePengumumanDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.ubah(id, dto, user, aktor);
  }

  @ApiOperation({
    summary: 'DELETE /pengumuman/:id',
    description: 'SQL: schema_yayasan.pengumuman, schema_yayasan.audit_log. Menghapus pengumuman sesuai wewenang jenjang.',
  })
  @Roles('SUPER_ADMIN', 'YAYASAN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU')
  @Delete(':id')
  @HttpCode(200)
  hapus(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.hapus(id, user, aktor);
  }
}
