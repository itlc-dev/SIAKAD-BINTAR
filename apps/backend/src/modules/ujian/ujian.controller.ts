import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { KartuQueryDto } from './ujian.dto';
import { UjianService } from './ujian.service';

/** Route `/ujian` bagian kartu (F4-07 MVP, sprint Putaran 5). Periode, sesi, ruang, dan penempatan diisi seed `75_ujian.sql`. */
@ApiTags('ujian')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('ujian')
@JenjangScope()
export class UjianController {
  constructor(private readonly svc: UjianService) {}

  @ApiOperation({
    summary: 'GET /ujian/kartu/status',
    description: 'SQL: fn_evaluasi_kartu (SECURITY DEFINER), fn_tunggakan_spp. Status kartu selalu dievaluasi ulang. Periode bawaan aktif. SIS dirinya; ORT anak; staf id_siswa wajib.',
  })
  @Roles('KASIR', 'BENDAHARA', 'ADMIN_JENJANG', 'SISWA', 'ORANG_TUA') @Get('kartu/status')
  status(@Query() q: KartuQueryDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.status(q, user, aktor);
  }

  @ApiOperation({
    summary: 'GET /ujian/kartu/cetak',
    description: 'SQL: fn_evaluasi_kartu, peserta_ujian, ruang_ujian, ruangan, jadwal_ujian, sesi_ujian. Desain NONE = 403 (dicek lebih dulu); penempatan belum DIUMUMKAN = 409.',
  })
  @Roles('SISWA', 'ORANG_TUA', 'STAF_TU', 'ADMIN_JENJANG') @Get('kartu/cetak')
  cetak(@Query() q: KartuQueryDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.cetak(q, user, aktor);
  }
}
