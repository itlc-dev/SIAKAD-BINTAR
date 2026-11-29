import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { CreatePrestasiDto, ListPrestasiQueryDto, UpdatePrestasiDto } from './prestasi.dto';
import { PrestasiService } from './prestasi.service';

@ApiTags('prestasi')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('prestasi')
@JenjangScope()
export class PrestasiController {
  constructor(private readonly service: PrestasiService) {}

  @ApiOperation({ summary: 'GET /prestasi/saya (saya)', description: 'SQL: siswa, prestasi_siswa, semester, tahun_ajaran.' })
  @Roles('SISWA') @Get('saya')
  saya(@CurrentUser() user: AuthUser, @Query() q: ListPrestasiQueryDto) {
    return this.service.saya(user, q);
  }

  @ApiOperation({ summary: 'GET /prestasi (list)', description: 'SQL: prestasi_siswa, siswa, semester, tahun_ajaran.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK') @Get()
  list(@Query() q: ListPrestasiQueryDto) {
    return this.service.list(q);
  }

  @ApiOperation({ summary: 'GET /prestasi/:id (detail)', description: 'SQL: prestasi_siswa, siswa, semester, tahun_ajaran.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK') @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.detail(id);
  }

  @ApiOperation({ summary: 'POST /prestasi (buat)', description: 'SQL: siswa, semester, prestasi_siswa.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'WALI_KELAS', 'GURU_BK') @Post()
  buat(@Body() dto: CreatePrestasiDto, @Aktor() aktor: AktorDb) {
    return this.service.buat(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /prestasi/:id (ubah)', description: 'SQL: prestasi_siswa, semester.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'WALI_KELAS', 'GURU_BK') @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePrestasiDto, @Aktor() aktor: AktorDb) {
    return this.service.ubah(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /prestasi/:id (hapus)', description: 'SQL: prestasi_siswa.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Delete(':id') @HttpCode(200)
  hapus(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.service.hapus(id, aktor);
  }
}
