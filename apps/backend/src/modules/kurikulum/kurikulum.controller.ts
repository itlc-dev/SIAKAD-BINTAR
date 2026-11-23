import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { CreateMapelDto, CreatePengampuDto, ListMapelQueryDto, ListPengampuQueryDto, UpdateMapelDto, UpdatePengampuDto } from './kurikulum.dto';
import { KurikulumService } from './kurikulum.service';

/** Route jenjang (F3-02 MVP). Mengatur: ADMIN_JENJANG, WAKIL_KEPALA_SEKOLAH. Membaca: ditambah GURU. SUPER_ADMIN lolos semua. */
@ApiTags('mapel')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('mapel')
@JenjangScope()
export class MapelController {
  constructor(private readonly svc: KurikulumService) {}

  @ApiOperation({ summary: 'GET /mapel (list)', description: 'SQL: mata_pelajaran. Cari kode atau nama (ILIKE), urut urutan_rapor lalu kode.' })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS') @Get()
  list(@Query() q: ListMapelQueryDto) {
    return this.svc.listMapel(q);
  }

  @ApiOperation({ summary: 'POST /mapel (buat)', description: 'SQL: mata_pelajaran (kode_mapel UNIQUE, CHECK kelompok_mapel).' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post()
  buat(@Body() dto: CreateMapelDto, @Aktor() aktor: AktorDb) {
    return this.svc.buatMapel(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /mapel/:id (ubah)', description: 'SQL: mata_pelajaran. Kode mapel tidak bisa diubah; nonaktifkan lewat is_active.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMapelDto, @Aktor() aktor: AktorDb) {
    return this.svc.ubahMapel(id, dto, aktor);
  }
}

@ApiTags('pengampu')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('pengampu')
@JenjangScope()
export class PengampuController {
  constructor(private readonly svc: KurikulumService) {}

  @ApiOperation({
    summary: 'GET /pengampu (list)',
    description: 'SQL: pengampu_mapel, guru, mata_pelajaran, rombel. GURU hanya melihat pengampu miliknya sendiri (guru.id_user); KS membaca semua (BUG-027).',
  })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS') @Get()
  list(@Query() q: ListPengampuQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.listPengampu(q, user);
  }

  @ApiOperation({
    summary: 'POST /pengampu (buat)',
    description: 'SQL: guru, mata_pelajaran, rombel, pengampu_mapel (UNIQUE guru+mapel+rombel+semester).',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post()
  buat(@Body() dto: CreatePengampuDto, @Aktor() aktor: AktorDb) {
    return this.svc.buatPengampu(dto, aktor);
  }

  @ApiOperation({
    summary: 'PATCH /pengampu/:id (ganti guru)',
    description: 'SQL: pengampu_mapel, jadwal_pelajaran (id_guru ikut diperbarui oleh trg_pengampu_guru_sinkron). BUG-079. 409 bila guru baru sudah mengajar pada jam yang sama atau nonaktif.',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Patch(':id')
  ganti(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePengampuDto, @Aktor() aktor: AktorDb) {
    return this.svc.gantiGuruPengampu(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'DELETE /pengampu/:id (hapus)',
    description: 'SQL: pengampu_mapel, jadwal_pelajaran, penilaian_sumatif. Ditolak 409 bila masih dipakai jadwal atau nilai.',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Delete(':id') @HttpCode(200)
  hapus(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.svc.hapusPengampu(id, aktor);
  }
}
