import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { HitungRaporDto } from './rapor.dto';
import { RaporService } from './rapor.service';

/** Route jenjang. Putaran 3 hanya hitung nilai rapor; Putaran 4 menambah daftar, catatan, persetujuan, dan PDF di modul ini. */
@ApiTags('rapor')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('rapor')
@JenjangScope()
export class RaporController {
  constructor(private readonly svc: RaporService) {}

  @ApiOperation({
    summary: 'POST /rapor/intrakurikuler/hitung',
    description: 'SQL: sp_hitung_rapor_rombel (SECURITY DEFINER, advisory lock per pengampu: sibuk = 409). Hasil {dihitung, belum_lengkap, terkunci, dilewati_agama}. Bobot/template belum diatur = 422.',
  })
  @Roles('ADMIN_JENJANG', 'GURU', 'WALI_KELAS') @Post('intrakurikuler/hitung') @HttpCode(200)
  hitung(@Body() dto: HitungRaporDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.hitung(dto, user, aktor);
  }
}
