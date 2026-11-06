import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  CreateKelasDto, CreateRombelDto, CreateSemesterDto, CreateTahunAjaranDto, ListKelasQueryDto, ListRombelQueryDto,
  ListSemesterQueryDto, ListTahunAjaranQueryDto, SetPenempatanDto, UpdateKelasDto, UpdateRombelDto,
} from './kelas.dto';
import { KelasService } from './kelas.service';
import { RombelService } from './rombel.service';
import { TahunAjaranService } from './tahun-ajaran.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. SUPER_ADMIN lolos semua @Roles(). */
@Controller('tahun-ajaran')
@JenjangScope()
export class TahunAjaranController {
  constructor(private readonly svc: TahunAjaranService) {}

  @Roles('ADMIN_JENJANG') @Get()
  list(@Query() q: ListTahunAjaranQueryDto) {
    return this.svc.listTahunAjaran(q);
  }

  @Roles('ADMIN_JENJANG') @Post()
  buat(@Body() dto: CreateTahunAjaranDto, @Aktor() aktor: AktorDb) {
    return this.svc.buatTahunAjaran(dto, aktor);
  }

  @Roles('ADMIN_JENJANG') @Patch(':id/aktifkan')
  aktifkan(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.svc.aktifkanTahunAjaran(id, aktor);
  }
}

@Controller('semester')
@JenjangScope()
export class SemesterController {
  constructor(private readonly svc: TahunAjaranService) {}

  @Roles('ADMIN_JENJANG') @Get()
  list(@Query() q: ListSemesterQueryDto) {
    return this.svc.listSemester(q);
  }

  @Roles('ADMIN_JENJANG') @Post()
  buat(@Body() dto: CreateSemesterDto, @Aktor() aktor: AktorDb) {
    return this.svc.buatSemester(dto, aktor);
  }

  @Roles('ADMIN_JENJANG') @Patch(':id/aktifkan')
  aktifkan(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.svc.aktifkanSemester(id, aktor);
  }
}

@Controller('kelas')
@JenjangScope()
export class KelasController {
  constructor(private readonly svc: KelasService) {}

  @Roles('ADMIN_JENJANG') @Get()
  list(@Query() q: ListKelasQueryDto) {
    return this.svc.list(q);
  }

  @Roles('ADMIN_JENJANG') @Post()
  buat(@Body() dto: CreateKelasDto, @Aktor() aktor: AktorDb) {
    return this.svc.buat(dto, aktor);
  }

  @Roles('ADMIN_JENJANG') @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateKelasDto, @Aktor() aktor: AktorDb) {
    return this.svc.ubah(id, dto, aktor);
  }

  @Roles('ADMIN_JENJANG') @Delete(':id') @HttpCode(200)
  hapus(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.svc.hapus(id, aktor);
  }
}

@Controller('rombel')
@JenjangScope()
export class RombelController {
  constructor(private readonly svc: RombelService) {}

  /** GURU dan WALI_KELAS hanya melihat rombel yang mereka walikan atau ajar (disaring di service). */
  @Roles('ADMIN_JENJANG', 'GURU', 'WALI_KELAS') @Get()
  list(@Query() q: ListRombelQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.list(q, user);
  }

  @Roles('ADMIN_JENJANG') @Post()
  buat(@Body() dto: CreateRombelDto, @Aktor() aktor: AktorDb) {
    return this.svc.buat(dto, aktor);
  }

  @Roles('ADMIN_JENJANG') @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRombelDto, @Aktor() aktor: AktorDb) {
    return this.svc.ubah(id, dto, aktor);
  }

  @Roles('ADMIN_JENJANG') @Put(':id/siswa')
  setSiswa(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetPenempatanDto, @Aktor() aktor: AktorDb) {
    return this.svc.setSiswa(id, dto, aktor);
  }
}
