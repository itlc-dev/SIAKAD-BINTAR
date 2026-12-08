import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  CreatePeriodeInputDto, FormatifQueryDto, GridQueryDto, HapusKolomK13Dto, HapusKolomSumatifDto, ListPeriodeInputQueryDto,
  SimpanFormatifDto, SimpanK13Dto, SimpanSumatifDto, UpdatePeriodeInputDto,
} from './penilaian.dto';
import { PenilaianService } from './penilaian.service';

/**
 * Route jenjang (F5-02 MVP, F5-01 periode input). Kepemilikan pengampu diperiksa service: tulis = guru pengampu sendiri (atau AJ),
 * baca = guru pengampu, wali kelas rombel, AJ, KS, WK. GURU dan WALI_KELAS di @Roles karena seed belum selalu memberi keduanya.
 */
@ApiTags('penilaian')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('penilaian')
@JenjangScope()
export class PenilaianController {
  constructor(private readonly svc: PenilaianService) {}

  @ApiOperation({
    summary: 'GET /penilaian/sumatif/grid',
    description: 'SQL: pengampu_mapel, tujuan_pembelajaran, lingkup_materi, penempatan_siswa, penilaian_sumatif, rapor_intrakurikuler (is_locked). Kolom SLM per TP + STS + SAS; sel membawa versi. Rombel K13: kolom kosong.',
  })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS') @Get('sumatif/grid')
  gridSumatif(@Query() q: GridQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.gridSumatif(q, user);
  }

  @ApiOperation({
    summary: 'PUT /penilaian/sumatif/grid (simpan sel)',
    description: 'SQL: penilaian_sumatif (SELECT FOR UPDATE, UPDATE/INSERT/DELETE, trg_naikkan_versi, trg_a_periode_input, trg_z_audit). Versi usang = 409 dengan errors[] per sel; periode ditutup = 423 (admin wajib alasan_override 3-500 karakter, 422 bila kosong); nilai di luar 0-100 = 400.',
  })
  @Roles('ADMIN_JENJANG', 'GURU', 'WALI_KELAS') @Put('sumatif/grid')
  simpanSumatif(@Query() q: GridQueryDto, @Body() dto: SimpanSumatifDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.simpanSumatif(q, dto, user, aktor);
  }

  @ApiOperation({
    summary: 'POST /penilaian/sumatif/hapus-kolom (FITUR-03 / AUD-03)',
    description: 'SQL: penilaian_sumatif, tujuan_pembelajaran, rapor_intrakurikuler, rapor_catatan, audit_log. Mengosongkan seluruh nilai kolom sumatif Merdeka (TES & NON_TES) bagi siswa non-terkunci & non-DIAJUKAN, opsional menghapus TP khusus rombel bila 0 referensi.',
  })
  @Roles('GURU', 'WALI_KELAS', 'ADMIN_JENJANG') @Post('sumatif/hapus-kolom') @HttpCode(200)
  hapusKolomSumatif(@Body() dto: HapusKolomSumatifDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.hapusKolomSumatif(dto, user, aktor);
  }

  @ApiOperation({
    summary: 'GET /penilaian/formatif',
    description: 'SQL: pengampu_mapel, tujuan_pembelajaran, penempatan_siswa, penilaian_formatif. Satu TP (id_tp kosong = TP pertama).',
  })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS') @Get('formatif')
  gridFormatif(@Query() q: FormatifQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.gridFormatif(q, user);
  }

  @ApiOperation({
    summary: 'PUT /penilaian/formatif (simpan sel)',
    description: 'SQL: penilaian_formatif (SELECT FOR UPDATE, UPDATE/INSERT/DELETE). id_tp wajib. Aturan 409/423/400 sama dengan grid sumatif.',
  })
  @Roles('ADMIN_JENJANG', 'GURU', 'WALI_KELAS') @Put('formatif')
  simpanFormatif(@Query() q: FormatifQueryDto, @Body() dto: SimpanFormatifDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.simpanFormatif(q, dto, user, aktor);
  }

  @ApiOperation({
    summary: 'GET /penilaian/k13/grid',
    description: 'SQL: pengampu_mapel, penempatan_siswa, penilaian_k13, konfigurasi_bobot_nilai, rapor_intrakurikuler (is_locked). Kolom Pengetahuan (PH1..N, PTS, PAS) & Keterampilan (Praktik, Produk, Proyek, Portofolio); sel membawa versi.',
  })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS') @Get('k13/grid')
  gridK13(@Query() q: GridQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.gridK13(q, user);
  }

  @ApiOperation({
    summary: 'PUT /penilaian/k13/grid (simpan sel)',
    description: 'SQL: penilaian_k13 (SELECT FOR UPDATE, UPDATE/INSERT/DELETE, trg_naikkan_versi, trg_a_periode_input, trg_z_audit). Versi usang = 409; periode ditutup = 423 (admin wajib alasan_override); nilai di luar 0-100 = 400.',
  })
  @Roles('ADMIN_JENJANG', 'GURU', 'WALI_KELAS') @Put('k13/grid')
  simpanK13(@Query() q: GridQueryDto, @Body() dto: SimpanK13Dto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.simpanK13(q, dto, user, aktor);
  }

  @ApiOperation({
    summary: 'POST /penilaian/k13/hapus-kolom (FITUR-03 / AUD-03 / AUD-08)',
    description: 'SQL: penilaian_k13, rapor_intrakurikuler, rapor_catatan, audit_log. Menghapus seluruh nilai satu kolom K13 bagi siswa non-terkunci & non-DIAJUKAN.',
  })
  @Roles('GURU', 'WALI_KELAS', 'ADMIN_JENJANG') @Post('k13/hapus-kolom') @HttpCode(200)
  hapusKolomK13(@Body() dto: HapusKolomK13Dto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.hapusKolomK13(dto, user, aktor);
  }

  @ApiOperation({ summary: 'GET /penilaian/periode-input', description: 'SQL: periode_input_nilai, rombel. Kosong id_semester = semester aktif.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS') @Get('periode-input')
  listPeriode(@Query() q: ListPeriodeInputQueryDto) {
    return this.svc.listPeriode(q);
  }

  @ApiOperation({
    summary: 'POST /penilaian/periode-input',
    description: 'SQL: periode_input_nilai (EXCLUDE ex_periode_input_tumpang: tumpang tindih = 409). Selama ada periode, nilai dan aksi rapor di luar rentang ditolak fn_cek_periode_input (423); admin wajib alasan_override (dicatat OVERRIDE_PERIODE di audit_log).',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('periode-input')
  buatPeriode(@Body() dto: CreatePeriodeInputDto, @Aktor() aktor: AktorDb) {
    return this.svc.buatPeriode(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /penilaian/periode-input/:id (FITUR-02 / AUD-14)', description: 'SQL: periode_input_nilai (id_semester immutable; overlap = 409).' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Patch('periode-input/:id')
  ubahPeriode(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePeriodeInputDto, @Aktor() aktor: AktorDb) {
    return this.svc.ubahPeriode(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /penilaian/periode-input/:id', description: 'SQL: periode_input_nilai.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Delete('periode-input/:id')
  hapusPeriode(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.svc.hapusPeriode(id, aktor);
  }
}
