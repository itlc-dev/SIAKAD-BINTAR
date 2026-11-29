import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { DashboardSiswaQueryDto } from './dashboard.dto';
import { DashboardService } from './dashboard.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu (`jenjang`, `guru`, `siswa`, dan ringkasan `/dashboard`). */
@ApiTags('dashboard')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('dashboard')
@JenjangScope()
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @ApiOperation({
    summary: 'GET /dashboard',
    description: 'SQL: fn_dashboard_jenjang, guru, pengampu_mapel, jadwal_pelajaran, siswa, absensi_harian, tagihan_spp, rapor_catatan. Mengembalikan dasbor ringkas sesuai role pengguna aktif pada jenjang ini.',
  })
  @Roles('SUPER_ADMIN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK', 'SISWA', 'ORANG_TUA')
  @Get()
  ringkas(@Query() q: DashboardSiswaQueryDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.dashboard.ringkas(user, aktor, q.id_siswa);
  }

  @ApiOperation({
    summary: 'GET /dashboard/jenjang',
    description: 'SQL: fn_dashboard_jenjang. Satu sekolah satu dashboard; rincian per peminatan (SMKTR, SMKBM) atau per tingkat. Angka eksekutif hanya KS.',
  })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH') @Get('jenjang')
  jenjang(@CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.dashboard.jenjang(user, aktor);
  }

  @ApiOperation({
    summary: 'GET /dashboard/guru',
    description: 'SQL: semester, guru, pengampu_mapel, rombel, jadwal_pelajaran, absensi_harian, v_konflik_absensi, penilaian_sumatif, rapor_intrakurikuler, rapor_catatan. Ringkasan jadwal hari ini, progres pengampu, dan rombel perwalian guru.',
  })
  @Roles('GURU', 'WALI_KELAS', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU_BK', 'ADMIN_JENJANG')
  @Get('guru')
  guru(@CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.dashboard.guru(user, aktor);
  }

  @ApiOperation({
    summary: 'GET /dashboard/siswa',
    description: 'SQL: semester, siswa, penempatan_siswa, jadwal_pelajaran, absensi_harian, rapor_catatan, rapor_intrakurikuler, tagihan_spp, periode_ujian, hak_akses_kartu_ujian. Ringkasan jadwal hari ini, presensi bulan ini, status rapor, tagihan, dan kartu ujian siswa.',
  })
  @Roles('SISWA', 'ORANG_TUA')
  @Get('siswa')
  siswa(@Query() q: DashboardSiswaQueryDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.dashboard.siswa(user, aktor, q.id_siswa);
  }
}
