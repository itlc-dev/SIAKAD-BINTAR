import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { JenjangScope, Roles } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { CreateRuanganDto, ListRuanganQueryDto, UpdateRuanganDto } from './ruangan.dto';
import { RuanganService } from './ruangan.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. */
@ApiTags('inventaris')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('inventaris/ruangan')
@JenjangScope()
export class RuanganController {
  constructor(private readonly ruangan: RuanganService) {}

  @ApiOperation({ summary: 'GET /inventaris/ruangan (list)', description: 'SQL: ruangan.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH') @Get()
  list(@Query() q: ListRuanganQueryDto) {
    return this.ruangan.list(q);
  }

  @ApiOperation({ summary: 'POST /inventaris/ruangan (create)', description: 'SQL: ruangan.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Post()
  create(@Body() dto: CreateRuanganDto, @Aktor() aktor: AktorDb) {
    return this.ruangan.create(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /inventaris/ruangan/:id (update)', description: 'SQL: ruangan. BUG-088. Kode ganda 409.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRuanganDto, @Aktor() aktor: AktorDb) {
    return this.ruangan.ubah(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /inventaris/ruangan/:id', description: 'SQL: ruangan, kelas, rombel, inventaris_aset, jadwal_pelajaran, ruang_ujian. BUG-088. 409 bila masih dipakai.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Delete(':id') @HttpCode(200)
  hapus(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.ruangan.hapus(id, aktor);
  }
}
