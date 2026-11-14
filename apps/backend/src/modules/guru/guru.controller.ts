import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { JenjangScope, Roles } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { CreateGuruDto, ListPegawaiQueryDto, UpdateGuruDto } from './guru.dto';
import { GuruService } from './guru.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. SUPER_ADMIN lolos semua @Roles(). */
@ApiTags('guru')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('guru')
@JenjangScope()
export class GuruController {
  constructor(private readonly guru: GuruService) {}

  @ApiOperation({ summary: 'GET /guru (list)', description: 'SQL: guru.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH') @Get()
  list(@Query() q: ListPegawaiQueryDto) {
    return this.guru.list(q);
  }

  @ApiOperation({ summary: 'GET /guru/:id (get)', description: 'SQL: guru.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.guru.get(id);
  }

  @ApiOperation({ summary: 'POST /guru (create)', description: 'SQL: guru.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Post()
  create(@Body() dto: CreateGuruDto, @Aktor() aktor: AktorDb) {
    return this.guru.create(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /guru/:id (update)', description: 'SQL: guru, users.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGuruDto, @Aktor() aktor: AktorDb) {
    return this.guru.update(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /guru/:id (remove)', description: 'SQL: guru, user_jenjang_access, user_roles, users, refresh_tokens.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Delete(':id') @HttpCode(200)
  remove(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.guru.remove(id, aktor);
  }
}
