import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/guards/access';
import { SKEMA_BEARER } from '../../common/swagger';
import { LaporanKeuanganYayasanQueryDto } from './yayasan.dto';
import { YayasanService } from './yayasan.service';

/**
 * Route Portal Yayasan (tanpa @JenjangScope, khusus YAYASAN dan SUPER_ADMIN):
 * - `GET /dashboard/yayasan` (YAY-01)
 * - `GET /keuangan/laporan/yayasan` (YAY-05)
 *
 * Dipisahkan dari `DashboardController` dan `KeuanganController` (keduanya memakai `@JenjangScope()` di level class)
 * supaya route yayasan tidak mewajibkan header `X-Jenjang` dan tidak berbenturan dengan route jenjang.
 */
@ApiTags('yayasan')
@ApiBearerAuth(SKEMA_BEARER)
@Controller()
export class YayasanController {
  constructor(private readonly yayasan: YayasanService) {}

  @ApiOperation({
    summary: 'GET /dashboard/yayasan (YAY-01)',
    description: 'SQL: unit_jenjang, users, audit_log, ppdb_periode, ppdb_pendaftar (schema_yayasan) serta siswa, guru, staf, pembayaran, tagihan_spp, absensi_harian (6 schema jenjang). Agregat lintas jenjang untuk Super Admin, di-cache 5 menit.',
  })
  @Roles('YAYASAN', 'SUPER_ADMIN')
  @Get('dashboard/yayasan')
  dashboard() {
    return this.yayasan.dashboard();
  }

  @ApiOperation({
    summary: 'GET /keuangan/laporan/yayasan (YAY-05)',
    description: 'SQL: unit_jenjang (schema_yayasan) serta pembayaran, tagihan_spp, siswa (6 schema jenjang). Rekap pendapatan, tunggakan, siswa menunggak, dan tren bulanan lintas jenjang. Angka uang berbentuk string.',
  })
  @Roles('YAYASAN', 'SUPER_ADMIN')
  @Get('keuangan/laporan/yayasan')
  laporanKeuangan(@Query() q: LaporanKeuanganYayasanQueryDto) {
    return this.yayasan.laporanKeuangan(q);
  }
}
