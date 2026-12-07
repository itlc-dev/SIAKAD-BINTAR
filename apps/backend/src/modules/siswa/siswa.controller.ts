import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { CreateMutasiSiswaDto, ListMutasiSiswaQueryDto, UpdateMutasiSiswaDto } from './mutasi.dto';
import { MutasiService } from './mutasi.service';
import { OrangTuaService } from './orang-tua.service';
import {
  CreateOrangTuaDto, CreateSiswaDto, HapusSiswaDto, ListOrangTuaQueryDto, ListSiswaQueryDto, SetOrtuSiswaDto, SimpanNikOrangTuaDto,
  UbahStatusSiswaDto, UpdateOrangTuaDto, UpdateSiswaDto,
} from './siswa.dto';
import { SiswaService } from './siswa.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. SUPER_ADMIN lolos semua @Roles(). */
@ApiTags('siswa')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('siswa')
@JenjangScope()
export class SiswaController {
  constructor(
    private readonly siswa: SiswaService,
    private readonly ortu: OrangTuaService,
    private readonly mutasi: MutasiService,
  ) {}

  /** `GET /siswa/me` dan route `/siswa/mutasi*` harus dideklarasikan sebelum `:id`, kalau tidak tertangkap ParseUUIDPipe. */
  @ApiOperation({ summary: 'GET /siswa/me (saya)', description: 'SQL: siswa, siswaOrtu, orangTua.' })
  @Roles('SISWA') @Get('me')
  saya(@CurrentUser() user: AuthUser) {
    return this.siswa.saya(user);
  }

  // ─── Mutasi Siswa (F3-16, ADM-49) ──────────────────────────────────────────────────────────────

  @ApiOperation({
    summary: 'GET /siswa/mutasi (listMutasi)',
    description: 'SQL: mutasi_siswa, siswa, semester, tahun_ajaran, penempatan_siswa (saringan WALI_KELAS).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU_BK', 'WALI_KELAS') @Get('mutasi')
  listMutasi(@Query() q: ListMutasiSiswaQueryDto, @CurrentUser() user: AuthUser) {
    return this.mutasi.list(q, user);
  }

  @ApiOperation({
    summary: 'POST /siswa/mutasi (buatMutasi)',
    description: 'SQL: mutasi_siswa, siswa (FOR UPDATE), penempatan_siswa, rombel, semester, schema_yayasan.wilayah, users, user_roles, user_jenjang_access.',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Post('mutasi')
  buatMutasi(@Body() dto: CreateMutasiSiswaDto, @Aktor() aktor: AktorDb) {
    return this.mutasi.buat(dto, aktor);
  }

  @ApiOperation({
    summary: 'GET /siswa/mutasi/:id (detailMutasi)',
    description: 'SQL: mutasi_siswa, siswa, semester, tahun_ajaran, penempatan_siswa (saringan WALI_KELAS).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU_BK', 'WALI_KELAS') @Get('mutasi/:id')
  detailMutasi(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.mutasi.detail(id, user);
  }

  @ApiOperation({
    summary: 'PATCH /siswa/mutasi/:id (ubahMutasi)',
    description: 'SQL: mutasi_siswa, siswa, semester, tahun_ajaran.',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Patch('mutasi/:id')
  ubahMutasi(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMutasiSiswaDto, @Aktor() aktor: AktorDb) {
    return this.mutasi.ubah(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'DELETE /siswa/mutasi/:id (hapusMutasi)',
    description: 'SQL: mutasi_siswa, siswa (FOR UPDATE). Audit hapus dicatat trg_z_audit.',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Delete('mutasi/:id') @HttpCode(200)
  hapusMutasi(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.mutasi.hapus(id, aktor);
  }

  /** GURU dan WALI_KELAS hanya melihat siswa di rombel yang mereka walikan atau ajar (disaring di service). */
  @ApiOperation({ summary: 'GET /siswa (list)', description: 'SQL: siswa, penempatanSiswa, rombel, pengampuMapel (saringan id_rombel dan GURU/WALI_KELAS).' })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK') @Get()
  list(@Query() q: ListSiswaQueryDto, @CurrentUser() user: AuthUser) {
    return this.siswa.list(q, user);
  }

  @ApiOperation({
    summary: 'POST /siswa (buat)',
    description: 'SQL: siswa, schema_yayasan.wilayah, users, user_roles, roles, unit_jenjang, user_jenjang_access (akun siswa, username NISN).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Post()
  buat(@Body() dto: CreateSiswaDto, @Aktor() aktor: AktorDb) {
    return this.siswa.buat(dto, aktor);
  }

  @ApiOperation({ summary: 'GET /siswa/:id (detail)', description: 'SQL: siswa, siswaOrtu, orangTua, penempatanSiswa, rombel (saringan GURU/WALI_KELAS).' })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK') @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.siswa.detail(id, user);
  }

  @ApiOperation({ summary: 'PATCH /siswa/:id (ubah)', description: 'SQL: siswa, schema_yayasan.wilayah, users (nama, email, no_hp ikut disalin ke akun).' })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSiswaDto, @Aktor() aktor: AktorDb) {
    return this.siswa.ubah(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'PATCH /siswa/:id/status (ubahStatus)',
    description: 'SQL: siswa, penempatan_siswa, rombel, schema_yayasan.audit_log (UBAH_STATUS_SISWA). Ubah status siswa alih-alih menghapus.',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Patch(':id/status')
  ubahStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UbahStatusSiswaDto, @Aktor() aktor: AktorDb) {
    return this.siswa.ubahStatus(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'DELETE /siswa/:id (hapus)',
    description: 'SQL: fn_siswa_punya_riwayat, trg_guard_hapus_siswa, siswa, penempatan_siswa, rombel, schema_yayasan.audit_log (HAPUS_SISWA). Hanya data salah input tanpa riwayat transaksi; wajib konfirmasi NISN atau nama.',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Delete(':id') @HttpCode(200)
  hapus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: HapusSiswaDto, @Aktor() aktor: AktorDb) {
    return this.siswa.hapus(id, dto, aktor);
  }

  @ApiOperation({ summary: 'PUT /siswa/:id/orang-tua (setOrangTua)', description: 'SQL: siswa (FOR UPDATE), orangTua, siswaOrtu.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Put(':id/orang-tua')
  setOrangTua(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetOrtuSiswaDto, @Aktor() aktor: AktorDb) {
    return this.ortu.setUntukSiswa(id, dto, aktor);
  }
}

@ApiTags('orang-tua')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('orang-tua')
@JenjangScope()
export class OrangTuaController {
  constructor(private readonly ortu: OrangTuaService) {}

  @ApiOperation({
    summary: 'GET /orang-tua/anak (anakSaya)',
    description: 'SQL: siswa_ortu, siswa, penempatan_siswa, rombel, kelas. Daftar anak milik akun ORANG_TUA yang sedang login (ROLE-02).',
  })
  @Roles('ORANG_TUA') @Get('anak')
  anakSaya(@CurrentUser() user: AuthUser) {
    return this.ortu.anakSaya(user);
  }

  @ApiOperation({ summary: 'GET /orang-tua (list)', description: 'SQL: orangTua.' })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Get()
  list(@Query() q: ListOrangTuaQueryDto) {
    return this.ortu.list(q);
  }

  @ApiOperation({ summary: 'POST /orang-tua (buat)', description: 'SQL: orangTua. Dibuat tanpa akun (id_user NULL) dan tanpa NIK (F3-10).' })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Post()
  buat(@Body() dto: CreateOrangTuaDto, @Aktor() aktor: AktorDb) {
    return this.ortu.buat(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /orang-tua/:id (ubah)', description: 'SQL: orangTua. Tanpa NIK dan id_user; tidak ada DELETE (USL-025).' })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOrangTuaDto, @Aktor() aktor: AktorDb) {
    return this.ortu.ubah(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'PUT /orang-tua/:id/nik',
    description: 'SQL: sp_simpan_nik_ortu, orang_tua (enkripsi AES-256 + HMAC-SHA256, F3-10).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Put(':id/nik')
  simpanNik(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SimpanNikOrangTuaDto, @Aktor() aktor: AktorDb) {
    return this.ortu.simpanNik(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'GET /orang-tua/:id/nik',
    description: 'SQL: fn_baca_nik_ortu, orang_tua, schema_yayasan.audit_log (BACA_NIK, F3-10).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Get(':id/nik')
  bacaNik(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.ortu.bacaNik(id, aktor);
  }
}
