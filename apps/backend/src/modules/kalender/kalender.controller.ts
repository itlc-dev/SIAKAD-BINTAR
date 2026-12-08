import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { Authenticated, CurrentUser, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { CreateAgendaKalenderDto, ListKalenderQueryDto, UpdateAgendaKalenderDto } from './kalender.dto';
import { KalenderService } from './kalender.service';

/** Route yayasan (tanpa @JenjangScope): Kalender Akademik lintas jenjang + per unit (F3-12 / R10). */
@ApiTags('kalender')
@ApiBearerAuth(SKEMA_BEARER)
@Controller('kalender')
export class KalenderController {
  constructor(private readonly svc: KalenderService) {}

  @ApiOperation({
    summary: 'GET /kalender',
    description: 'SQL: schema_yayasan.agenda_kalender (+ users). Semua user login membaca agenda yayasan dan unit miliknya. Filter: jenis, bulan (YYYY-MM), dari, sampai, jenjang, tahun_ajaran, q.',
  })
  @Authenticated()
  @Get()
  list(@Query() q: ListKalenderQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.list(q, user);
  }

  @ApiOperation({
    summary: 'GET /kalender/:id',
    description: 'SQL: schema_yayasan.agenda_kalender (+ users). Detail satu agenda kalender sesuai cakupan jenjang user.',
  })
  @Authenticated()
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.svc.detail(id, user);
  }

  @ApiOperation({
    summary: 'POST /kalender',
    description: 'SQL: schema_yayasan.agenda_kalender, schema_yayasan.audit_log. SUPER_ADMIN mengelola agenda yayasan maupun jenjang; YAYASAN mengelola agenda tingkat yayasan; ADMIN_JENJANG dan WAKIL_KEPALA_SEKOLAH hanya agenda unitnya.',
  })
  @Roles('SUPER_ADMIN', 'YAYASAN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH')
  @Post()
  buat(@Body() dto: CreateAgendaKalenderDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.buat(dto, user, aktor);
  }

  @ApiOperation({
    summary: 'PATCH /kalender/:id',
    description: 'SQL: schema_yayasan.agenda_kalender, schema_yayasan.audit_log. Memperbarui agenda kalender sesuai wewenang jenjang.',
  })
  @Roles('SUPER_ADMIN', 'YAYASAN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH')
  @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAgendaKalenderDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.ubah(id, dto, user, aktor);
  }

  @ApiOperation({
    summary: 'DELETE /kalender/:id',
    description: 'SQL: schema_yayasan.agenda_kalender, schema_yayasan.audit_log. Menghapus agenda kalender sesuai wewenang jenjang.',
  })
  @Roles('SUPER_ADMIN', 'YAYASAN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH')
  @Delete(':id')
  @HttpCode(200)
  hapus(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.hapus(id, user, aktor);
  }
}
