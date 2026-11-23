import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { DashboardService } from './dashboard.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. Dashboard yayasan ada di `/yayasan/dashboard` (modul user). */
@ApiTags('dashboard')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('dashboard')
@JenjangScope()
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @ApiOperation({
    summary: 'GET /dashboard/jenjang (ADM-01)',
    description: 'SQL: fn_dashboard_jenjang. Satu sekolah satu dashboard; rincian per peminatan (SMKTR, SMKBM) atau per tingkat. Angka eksekutif hanya KS.',
  })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH') @Get('jenjang')
  jenjang(@CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.dashboard.jenjang(user, aktor);
  }
}
