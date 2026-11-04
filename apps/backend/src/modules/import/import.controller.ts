import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UnsupportedMediaTypeException } from '@nestjs/common';
import type { Request } from 'express';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { DetailImporQueryDto, UnggahImporQueryDto } from './import.dto';
import { ImportService } from './import.service';

const TIPE_CSV = ['text/csv', 'application/csv', 'text/plain'];

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. */
@Controller('import')
@JenjangScope()
export class ImportController {
  constructor(private readonly impor: ImportService) {}

  /** Badan = CSV mentah (Content-Type: text/csv), di-stream. Bukan multipart: tanpa Multer dan tanpa file di disk. */
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Post('batch')
  unggah(@Query() q: UnggahImporQueryDto, @Req() req: Request, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    if (!req.is(TIPE_CSV)) {
      throw new UnsupportedMediaTypeException('Kirim CSV mentah sebagai badan permintaan dengan Content-Type: text/csv');
    }
    return this.impor.unggah(req, q.jenis, q.nama_berkas, user, aktor);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Get('batch/:id')
  detail(@Param('id', ParseUUIDPipe) id: string, @Query() q: DetailImporQueryDto, @CurrentUser() user: AuthUser) {
    return this.impor.detail(id, q.page, q.limit, user);
  }

  @Roles('ADMIN_JENJANG') @Post('batch/:id/terapkan') @HttpCode(200)
  terapkan(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.impor.terapkan(id, user, aktor);
  }
}
