import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  CreatePengaduanDto,
  CreateResponPengaduanDto,
  EskalasiPengaduanDto,
  ListPengaduanQueryDto,
  UpdateStatusPengaduanDto,
} from './pengaduan.dto';
import { PengaduanService } from './pengaduan.service';

/** Route pengaduan jenjang (F4-03 / N8 / R12): wajib X-Jenjang. SUPER_ADMIN otomatis lolos semua @Roles(). */
@ApiTags('pengaduan')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('pengaduan')
@JenjangScope()
export class PengaduanController {
  constructor(private readonly pengaduan: PengaduanService) {}

  @ApiOperation({
    summary: 'GET /pengaduan (daftar)',
    description: 'SQL: pengaduan, pengaduan_respon, guru; schema_yayasan.users. Daftar pengaduan masuk unit difilter sesuai role (ADM-39).',
  })
  @Roles('GURU_BK', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH')
  @Get()
  daftar(@Query() q: ListPengaduanQueryDto, @CurrentUser() user: AuthUser) {
    return this.pengaduan.daftar(q, user);
  }

  /** Dideklarasikan SEBELUM `:id` agar tidak tertangkap ParseUUIDPipe. */
  @ApiOperation({
    summary: 'GET /pengaduan/saya (saya)',
    description: 'SQL: pengaduan, pengaduan_respon, guru; schema_yayasan.users. Daftar pengaduan milik pelapor (SO-06).',
  })
  @Roles('SISWA', 'ORANG_TUA')
  @Get('saya')
  saya(@Query() q: ListPengaduanQueryDto, @CurrentUser() user: AuthUser) {
    return this.pengaduan.saya(q, user);
  }

  @ApiOperation({
    summary: 'GET /pengaduan/:id (detail)',
    description: 'SQL: pengaduan, pengaduan_respon, guru; schema_yayasan.users. Detail pengaduan & linimasa respon (ADM-39, SO-06 / GAP-23, YAY-06).',
  })
  @Roles('SISWA', 'ORANG_TUA', 'GURU_BK', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH')
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.pengaduan.detail(id, user);
  }

  @ApiOperation({
    summary: 'POST /pengaduan (buat)',
    description: 'SQL: pengaduan. Mengirim pengaduan baru ke BK, ADMIN, atau YAYASAN (SO-06).',
  })
  @Roles('SISWA', 'ORANG_TUA')
  @Post()
  buat(@Body() dto: CreatePengaduanDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.pengaduan.buat(dto, user, aktor);
  }

  @ApiOperation({
    summary: 'POST /pengaduan/:id/respon (tambahRespon)',
    description: 'SQL: pengaduan, pengaduan_respon, guru. Menambahkan balasan atau catatan internal penangan (ADM-39, YAY-06).',
  })
  @Roles('GURU_BK', 'ADMIN_JENJANG')
  @Post(':id/respon')
  tambahRespon(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateResponPengaduanDto,
    @CurrentUser() user: AuthUser,
    @Aktor() aktor: AktorDb,
  ) {
    return this.pengaduan.tambahRespon(id, dto, user, aktor);
  }

  @ApiOperation({
    summary: 'PATCH /pengaduan/:id/status (ubahStatus)',
    description: 'SQL: pengaduan, guru. Memperbarui status, prioritas, atau guru penangan pengaduan (ADM-39, YAY-06).',
  })
  @Roles('GURU_BK', 'ADMIN_JENJANG')
  @Patch(':id/status')
  ubahStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStatusPengaduanDto,
    @CurrentUser() user: AuthUser,
    @Aktor() aktor: AktorDb,
  ) {
    return this.pengaduan.ubahStatus(id, dto, user, aktor);
  }

  @ApiOperation({
    summary: 'POST /pengaduan/:id/eskalasi (eskalasi)',
    description: 'SQL: pengaduan, pengaduan_respon. Mengeskalasi pengaduan ke tingkat YAYASAN beserta alasannya (ADM-39).',
  })
  @Roles('GURU_BK', 'ADMIN_JENJANG')
  @Post(':id/eskalasi')
  @HttpCode(200)
  eskalasi(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EskalasiPengaduanDto,
    @CurrentUser() user: AuthUser,
    @Aktor() aktor: AktorDb,
  ) {
    return this.pengaduan.eskalasi(id, dto, user, aktor);
  }
}
