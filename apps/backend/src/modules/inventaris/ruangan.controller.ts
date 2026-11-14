import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { JenjangScope, Roles } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { CreateRuanganDto, ListRuanganQueryDto } from './ruangan.dto';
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
}
