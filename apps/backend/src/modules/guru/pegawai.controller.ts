import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import { Roles } from '../../common/guards/access';
import { ListPegawaiQueryDto } from './guru.dto';
import { PegawaiService } from './pegawai.service';

/** Route yayasan (tanpa @JenjangScope(), tanpa X-Jenjang): lintas jenjang untuk YAYASAN dan SUPER_ADMIN. */
@ApiTags('pegawai')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('pegawai')
export class PegawaiController {
  constructor(private readonly pegawai: PegawaiService) {}

  @ApiOperation({ summary: 'GET /pegawai/lintas-jenjang (lintasJenjang)', description: 'SQL: userJenjangAccess, user.' })
  @Roles('YAYASAN', 'SUPER_ADMIN') @Get('lintas-jenjang')
  lintasJenjang(@Query() q: ListPegawaiQueryDto) {
    return this.pegawai.lintasJenjang(q);
  }
}
