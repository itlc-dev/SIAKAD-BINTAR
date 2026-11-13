import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { AbsensiHarianQueryDto, HitungRekapDto, RekapAbsensiQueryDto, SimpanAbsensiDto } from './absensi.dto';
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

  @ApiOperation({
    summary: 'POST /absensi/rekap/hitung (koreksi manual)',
    description: 'SQL: sp_hitung_rekap_absensi untuk semester aktif. Isi bulan dan tahun bersamaan; kosong = bulan ini (WIB). Job malam memakai fungsi yang sama.',
  })
  @Roles('ADMIN_JENJANG') @Post('rekap/hitung') @HttpCode(200)
  hitungRekap(@Body() dto: HitungRekapDto, @Aktor() aktor: AktorDb) {
    return this.svc.hitungUlangRekap(dto, aktor);
  }

  @ApiOperation({
    summary: 'POST /absensi/:id/bukti (multipart)',
    description: 'SQL: absensi_harian, storage_objects (schema_yayasan). Surat sakit/izin (PDF, JPEG, PNG, maks 10 MB) untuk catatan SAKIT atau IZIN. :id = absensi_harian.id dari GET /absensi/harian. Penyimpanan: disk VPS 2 (BERKAS_DIR); 503 bila belum dikonfigurasi.',
  })
  @ApiConsumes('multipart/form-data')
  @Roles('ADMIN_JENJANG', 'WALI_KELAS', 'GURU') @Post(':id/bukti')
  unggahBukti(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.unggahBukti(req, id, user, aktor);
  }

  @ApiOperation({ summary: 'GET /absensi/:id/bukti (unduh)', description: 'SQL: absensi_harian, storage_objects (schema_yayasan), siswa_ortu. Berkas dialirkan apa adanya (bukan envelope JSON). Hak: staf, siswa miliknya, orang tua anaknya.' })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WALI_KELAS', 'GURU', 'GURU_BK', 'SISWA', 'ORANG_TUA') @Get(':id/bukti')
  bukaBukti(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.svc.bukaBukti(id, user);
  }
}
