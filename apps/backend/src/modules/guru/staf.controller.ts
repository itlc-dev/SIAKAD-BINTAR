import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { JenjangScope, Roles } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { ListPegawaiQueryDto } from './guru.dto';
import { CreateStafDto, UpdateStafDto } from './staf.dto';
import { StafService } from './staf.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. */
@ApiTags('staf')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('staf')
@JenjangScope()
export class StafController {
  constructor(private readonly staf: StafService) {}

  @ApiOperation({ summary: 'GET /staf (list)', description: 'SQL: staf, schema_yayasan.users, user_roles, roles, unit_jenjang (username, email, role).' })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'BENDAHARA') @Get()
  list(@Query() q: ListPegawaiQueryDto) {
    return this.staf.list(q);
  }

  @ApiOperation({ summary: 'GET /staf/:id (get)', description: 'SQL: staf, schema_yayasan.users, user_roles, roles, unit_jenjang (username, email, role).' })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'BENDAHARA') @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.staf.get(id);
  }

  @ApiOperation({ summary: 'POST /staf (create)', description: 'SQL: staf, users, user_roles, roles, unit_jenjang, user_jenjang_access (akun staf). K-05: BENDAHARA mengelola KASIR; AJ/TU mengelola STAF_TU.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'BENDAHARA') @Post()
  create(@Body() dto: CreateStafDto, @Aktor() aktor: AktorDb) {
    return this.staf.create(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /staf/:id (update)', description: 'SQL: staf, users, user_roles, refresh_tokens (ganti role mencabut sesi).' })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'BENDAHARA') @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStafDto, @Aktor() aktor: AktorDb) {
    return this.staf.update(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /staf/:id (remove)', description: 'SQL: staf, user_jenjang_access, user_roles, users, refresh_tokens.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'BENDAHARA') @Delete(':id') @HttpCode(200)
  remove(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.staf.remove(id, aktor);
  }
}
