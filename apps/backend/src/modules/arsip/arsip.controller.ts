import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { JenjangScope, Roles } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { BerkasArsipQueryDto, ListArsipQueryDto, UpdateArsipDto } from './arsip.dto';
import { ArsipService } from './arsip.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. Kepala sekolah hanya membaca. */
@ApiTags('arsip')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('arsip')
@JenjangScope()
export class ArsipController {
  constructor(private readonly arsip: ArsipService) {}

  @ApiOperation({ summary: 'GET /arsip (list)', description: 'SQL: arsip_dokumen, users, storage_objects.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH') @Get()
  list(@Query() q: ListArsipQueryDto) {
    return this.arsip.list(q);
  }

  @ApiOperation({ summary: 'GET /arsip/:id (get)', description: 'SQL: arsip_dokumen, users, storage_objects.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH') @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.arsip.get(id);
  }

  @ApiOperation({ summary: 'GET /arsip/:id/berkas (bukaBerkas)', description: 'SQL: arsip_dokumen, storage_objects.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH') @Get(':id/berkas')
  bukaBerkas(@Param('id', ParseUUIDPipe) id: string, @Query() q: BerkasArsipQueryDto) {
    return this.arsip.bukaBerkas(id, q.unduh === true);
  }

  /** Multipart: `judul`, `kategori`, dan field lain dikirim SEBELUM `file`. Aliran berkas dibaca langsung dari `req` (tanpa multer). */
  @ApiOperation({ summary: 'POST /arsip (create)', description: 'SQL: arsip_dokumen, storage_objects.' })
  @ApiConsumes('multipart/form-data')
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Post()
  create(@Req() req: Request, @Aktor() aktor: AktorDb) {
    return this.arsip.create(req, aktor);
  }

  @ApiOperation({ summary: 'PATCH /arsip/:id (update)', description: 'SQL: arsip_dokumen.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateArsipDto, @Aktor() aktor: AktorDb) {
    return this.arsip.update(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /arsip/:id (remove)', description: 'SQL: arsip_dokumen.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Delete(':id') @HttpCode(200)
  remove(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.arsip.remove(id, aktor);
  }
}
