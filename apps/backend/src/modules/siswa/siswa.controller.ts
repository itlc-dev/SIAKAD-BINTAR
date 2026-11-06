import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { OrangTuaService } from './orang-tua.service';
import {
  CreateOrangTuaDto, CreateSiswaDto, ListOrangTuaQueryDto, ListSiswaQueryDto, SetOrtuSiswaDto, UpdateSiswaDto,
} from './siswa.dto';
import { SiswaService } from './siswa.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. SUPER_ADMIN lolos semua @Roles(). */
@Controller('siswa')
@JenjangScope()
export class SiswaController {
  constructor(private readonly siswa: SiswaService, private readonly ortu: OrangTuaService) {}

  /** `GET /siswa/me` harus dideklarasikan sebelum `:id`, kalau tidak "me" ditolak ParseUUIDPipe. */
  @Roles('SISWA') @Get('me')
  saya(@CurrentUser() user: AuthUser) {
    return this.siswa.saya(user);
  }

  /** GURU dan WALI_KELAS hanya melihat siswa di rombel yang mereka walikan atau ajar (disaring di service). */
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK') @Get()
  list(@Query() q: ListSiswaQueryDto, @CurrentUser() user: AuthUser) {
    return this.siswa.list(q, user);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Post()
  buat(@Body() dto: CreateSiswaDto, @Aktor() aktor: AktorDb) {
    return this.siswa.buat(dto, aktor);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK') @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.siswa.detail(id, user);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSiswaDto, @Aktor() aktor: AktorDb) {
    return this.siswa.ubah(id, dto, aktor);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Delete(':id') @HttpCode(200)
  hapus(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.siswa.hapus(id, aktor);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Put(':id/orang-tua')
  setOrangTua(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetOrtuSiswaDto, @Aktor() aktor: AktorDb) {
    return this.ortu.setUntukSiswa(id, dto, aktor);
  }
}

@Controller('orang-tua')
@JenjangScope()
export class OrangTuaController {
  constructor(private readonly ortu: OrangTuaService) {}

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Get()
  list(@Query() q: ListOrangTuaQueryDto) {
    return this.ortu.list(q);
  }

  @Roles('ADMIN_JENJANG', 'STAF_TU') @Post()
  buat(@Body() dto: CreateOrangTuaDto, @Aktor() aktor: AktorDb) {
    return this.ortu.buat(dto, aktor);
  }
}
