import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { JenjangScope, Roles } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { SimpanBobotNilaiDto } from './bobot-nilai.dto';
import { BobotNilaiService } from './bobot-nilai.service';

/** Konfigurasi bobot nilai, metode hitung rapor, dan KKM (`ADM-17`, `GET/PUT /bobot-nilai`). */
@ApiTags('bobot-nilai')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('bobot-nilai')
@JenjangScope()
export class BobotNilaiController {
  constructor(private readonly svc: BobotNilaiService) {}

  @ApiOperation({
    summary: 'GET /bobot-nilai (list)',
    description: 'SQL: konfigurasi_bobot_nilai. Urut default jenjang lebih dulu, lalu konfigurasi khusus mapel/tingkat/fase/peminatan/semester.',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS') @Get()
  list() {
    return this.svc.list();
  }

  @ApiOperation({
    summary: 'PUT /bobot-nilai (simpan)',
    description: 'SQL: konfigurasi_bobot_nilai (ux_konfigurasi_bobot_cakupan: duplikat cakupan = 409, ck_bobot_*). Menambah atau memperbarui konfigurasi bobot Merdeka & K13 serta KKM.',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Put()
  simpan(@Body() dto: SimpanBobotNilaiDto, @Aktor() aktor: AktorDb) {
    return this.svc.simpan(dto, aktor);
  }

  @ApiOperation({
    summary: 'DELETE /bobot-nilai/:id (hapus)',
    description: 'SQL: konfigurasi_bobot_nilai. Menghapus konfigurasi khusus (default jenjang tidak boleh dihapus = 409).',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Delete(':id') @HttpCode(200)
  hapus(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.svc.hapus(id, aktor);
  }
}
