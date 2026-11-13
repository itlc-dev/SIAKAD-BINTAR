import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { AbsensiHarianQueryDto, RekapAbsensiQueryDto, SimpanAbsensiDto } from './absensi.dto';
import { AbsensiService } from './absensi.service';

/**
 * Route jenjang (F3-03 MVP). SEMENTARA: KEP-07, absensi harian per rombel oleh wali kelas (GAP-13 opsi A).
 * GURU ikut di @Roles karena seed belum selalu memberi role WALI_KELAS; service tetap mewajibkan rombel.id_wali_kelas = guru user.
 */
@ApiTags('absensi')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('absensi')
@JenjangScope()
export class AbsensiController {
  constructor(private readonly svc: AbsensiService) {}

  @ApiOperation({
    summary: 'GET /absensi/harian',
    description: 'SQL: rombel, semester, penempatan_siswa, absensi_harian. Semua siswa AKTIF rombel; belum diisi = status null.',
  })
  @Roles('ADMIN_JENJANG', 'WALI_KELAS', 'GURU') @Get('harian')
  harian(@Query() q: AbsensiHarianQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.harian(q, user);
  }

  @ApiOperation({
    summary: 'PUT /absensi/harian (bulk upsert)',
    description: 'SQL: absensi_harian (ON CONFLICT id_siswa+tanggal), rekap_absensi_bulanan dihitung ulang (SEMENTARA). Hanya wali kelas rombel itu atau AJ.',
  })
  @Roles('ADMIN_JENJANG', 'WALI_KELAS', 'GURU') @Put('harian')
  simpan(@Query() q: AbsensiHarianQueryDto, @Body() dto: SimpanAbsensiDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.simpan(q, dto, user, aktor);
  }

  @ApiOperation({ summary: 'GET /absensi/rekap', description: 'SQL: rekap_absensi_bulanan, siswa, rombel, siswa_ortu. Urut alpha terbanyak.' })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WALI_KELAS', 'GURU', 'GURU_BK', 'SISWA', 'ORANG_TUA') @Get('rekap')
  rekap(@Query() q: RekapAbsensiQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.rekap(q, user);
  }
}
