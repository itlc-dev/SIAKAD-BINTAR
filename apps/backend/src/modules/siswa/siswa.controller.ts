import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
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
  constructor(private readonly siswa: SiswaService, private readonly ortu: OrangTuaService) {}

  /** `GET /siswa/me` harus dideklarasikan sebelum `:id`, kalau tidak "me" ditolak ParseUUIDPipe. */
  @ApiOperation({ summary: 'GET /siswa/me (saya)', description: 'SQL: siswa, siswaOrtu, orangTua.' })
  @Roles('SISWA') @Get('me')
  saya(@CurrentUser() user: AuthUser) {
    return this.siswa.saya(user);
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
