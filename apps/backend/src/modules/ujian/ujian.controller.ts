import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { DispensasiService } from './dispensasi.service';
import { DispensasiDto, KartuQueryDto, RiwayatDispensasiQueryDto } from './ujian.dto';
import { UjianService } from './ujian.service';

/** Route `/ujian` bagian kartu (F4-07 MVP, sprint Putaran 5). Periode, sesi, ruang, dan penempatan diisi seed `75_ujian.sql`. */
@ApiTags('ujian')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('ujian')
@JenjangScope()
export class UjianController {
  constructor(private readonly svc: UjianService, private readonly dispensasi: DispensasiService) {}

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

  @ApiOperation({
    summary: 'POST /ujian/kartu/dispensasi',
    description: 'SQL: sp_override_kartu (definer), fn_evaluasi_kartu, riwayat_override_kasir. KSR-03. hari 1-7 (sampai akhir hari ke-N, dipotong akhir periode ujian); '
      + 'dicatat ke shift kasir yang sedang BUKA (tanpa shift 409). Hanya siswa menunggak (BLOCKED atau EXPIRED_OVERRIDE = perpanjangan); dispensasi aktif atau siswa lunas 409.',
  })
  @Roles('KASIR') @Post('kartu/dispensasi')
  beriDispensasi(@Body() dto: DispensasiDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.dispensasi.beri(dto, user, aktor);
  }

  @ApiOperation({
    summary: 'GET /ujian/kartu/riwayat-override',
    description: 'SQL: riwayat_override_kasir, hak_akses_kartu_ujian, siswa, staf. KSR-09. Jejak dispensasi satu periode (bawaan aktif), terbaru dulu, maks 200, plus jumlah per petugas.',
  })
  @Roles('BENDAHARA', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH') @Get('kartu/riwayat-override')
  riwayatDispensasi(@Query() q: RiwayatDispensasiQueryDto) {
    return this.dispensasi.riwayat(q);
  }
}
