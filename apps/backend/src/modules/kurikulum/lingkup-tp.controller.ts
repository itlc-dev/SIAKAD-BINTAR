import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  CreateLingkupMateriDto, CreateTpDto, ListLingkupMateriQueryDto, ListTpQueryDto, UpdateLingkupMateriDto, UpdateTpDto,
} from './lingkup-tp.dto';
import { LingkupTpService } from './lingkup-tp.service';

const BACA = ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS'] as const;
/** Menulis: AJ dan WK untuk semua mapel; GURU (guru mapel) hanya untuk mapel yang diampunya (diperiksa service, 403). */
const TULIS = ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'GURU'] as const;

/** Lingkup Materi (BUG-105; ADM-16). */
@ApiTags('lingkup-materi')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('lingkup-materi')
@JenjangScope()
export class LingkupMateriController {
  constructor(private readonly svc: LingkupTpService) {}

  @ApiOperation({ summary: 'GET /lingkup-materi (list)', description: 'SQL: lingkup_materi (+ jumlah TP). Wajib id_mata_pelajaran; tingkat menyertakan LM tanpa tingkat.' })
  @Roles(...BACA) @Get()
  list(@Query() q: ListLingkupMateriQueryDto) {
    return this.svc.listLm(q);
  }

  @ApiOperation({ summary: 'POST /lingkup-materi (buat)', description: 'SQL: lingkup_materi, mata_pelajaran, pengampu_mapel. Kode unik per mapel dan tingkat (409).' })
  @Roles(...TULIS) @Post()
  buat(@Body() dto: CreateLingkupMateriDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.buatLm(dto, user, aktor);
  }

  @ApiOperation({ summary: 'PATCH /lingkup-materi/:id (ubah)', description: 'SQL: lingkup_materi. Mapel dan tingkat tidak bisa diganti.' })
  @Roles(...TULIS) @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLingkupMateriDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.ubahLm(id, dto, user, aktor);
  }

  @ApiOperation({ summary: 'DELETE /lingkup-materi/:id', description: 'SQL: lingkup_materi, tujuan_pembelajaran, penilaian_sumatif. Masih punya TP atau nilai = 409.' })
  @Roles(...TULIS) @Delete(':id') @HttpCode(200)
  hapus(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.hapusLm(id, user, aktor);
  }
}

/** Tujuan Pembelajaran (BUG-105; ADM-16). `POST /tp/import` ada di kontrak tetapi belum dibangun (butuh jenis impor "TP"). */
@ApiTags('tp')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('tp')
@JenjangScope()
export class TpController {
  constructor(private readonly svc: LingkupTpService) {}

  @ApiOperation({ summary: 'GET /tp (list)', description: 'SQL: tujuan_pembelajaran (+ jumlah nilai yang memakai). Wajib id_mata_pelajaran; id_rombel kosong = TP terpusat.' })
  @Roles(...BACA) @Get()
  list(@Query() q: ListTpQueryDto) {
    return this.svc.listTp(q);
  }

  @ApiOperation({ summary: 'POST /tp (buat)', description: 'SQL: tujuan_pembelajaran, lingkup_materi, rombel. Tingkat dan fase diwarisi dari LM. Kode unik per mapel, tingkat, rombel (409).' })
  @Roles(...TULIS) @Post()
  buat(@Body() dto: CreateTpDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.buatTp(dto, user, aktor);
  }

  @ApiOperation({ summary: 'PATCH /tp/:id (ubah)', description: 'SQL: tujuan_pembelajaran. Mapel, LM, dan rombel tidak bisa diganti.' })
  @Roles(...TULIS) @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTpDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.ubahTp(id, dto, user, aktor);
  }

  @ApiOperation({ summary: 'DELETE /tp/:id', description: 'SQL: tujuan_pembelajaran, penilaian_formatif, penilaian_sumatif. Sudah dipakai nilai = 409.' })
  @Roles(...TULIS) @Delete(':id') @HttpCode(200)
  hapus(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.hapusTp(id, user, aktor);
  }
}
