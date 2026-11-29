import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  AnggotaRombelQueryDto, CreateKelasDto, CreateRombelDto, CreateSemesterDto, CreateTahunAjaranDto, CreateTemplateKelasDto,
  ListKelasQueryDto, ListRombelQueryDto, ListSemesterQueryDto, ListTahunAjaranQueryDto, ListTemplateKelasQueryDto,
  NaikSemesterDto, SetPenempatanDto, UpdateKelasDto, UpdateRombelDto, UpdateTemplateKelasDto,
} from './kelas.dto';
import { KelasService } from './kelas.service';
import { RombelService } from './rombel.service';
import { TahunAjaranService } from './tahun-ajaran.service';
import { TemplateKelasService } from './template-kelas.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. SUPER_ADMIN lolos semua @Roles(). */
@ApiTags('tahun-ajaran')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('tahun-ajaran')
@JenjangScope()
export class TahunAjaranController {
  constructor(private readonly svc: TahunAjaranService) {}

  @ApiOperation({ summary: 'GET /tahun-ajaran (list)', description: 'SQL: tahunAjaran.' })
  @Roles('ADMIN_JENJANG') @Get()
  list(@Query() q: ListTahunAjaranQueryDto) {
    return this.svc.listTahunAjaran(q);
  }

  @ApiOperation({ summary: 'POST /tahun-ajaran (buat)', description: 'SQL: tahunAjaran.' })
  @Roles('ADMIN_JENJANG') @Post()
  buat(@Body() dto: CreateTahunAjaranDto, @Aktor() aktor: AktorDb) {
    return this.svc.buatTahunAjaran(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /tahun-ajaran/:id/aktifkan (aktifkan)', description: 'SQL: tahunAjaran, semester.' })
  @Roles('ADMIN_JENJANG') @Patch(':id/aktifkan')
  aktifkan(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.svc.aktifkanTahunAjaran(id, aktor);
  }
}

@ApiTags('semester')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('semester')
@JenjangScope()
export class SemesterController {
  constructor(private readonly svc: TahunAjaranService) {}

  @ApiOperation({ summary: 'GET /semester (list)', description: 'SQL: semester. Data referensi: semua staf jenjang boleh membaca (pemilih semester di halaman guru, wali kelas, kepala sekolah; BUG-027).' })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK', 'STAF_TU', 'KASIR', 'BENDAHARA') @Get()
  list(@Query() q: ListSemesterQueryDto) {
    return this.svc.listSemester(q);
  }

  @ApiOperation({ summary: 'POST /semester (buat)', description: 'SQL: tahunAjaran, semester.' })
  @Roles('ADMIN_JENJANG') @Post()
  buat(@Body() dto: CreateSemesterDto, @Aktor() aktor: AktorDb) {
    return this.svc.buatSemester(dto, aktor);
  }

  /** Sebelum `:id` supaya tidak tertangkap ParseUUIDPipe. */
  @ApiOperation({
    summary: 'GET /semester/kesiapan-naik (daftar periksa K-14 / PRM-16)',
    description: 'SQL: fn_kesiapan_naik_semester(). Memeriksa semester berikutnya, kelengkapan persetujuan rapor, kurikulum, interval, rombel, dan jadwal.',
  })
  @Roles('ADMIN_JENJANG') @Get('kesiapan-naik')
  kesiapanNaik() {
    return this.svc.kesiapanNaikSemester();
  }

  @ApiOperation({
    summary: 'POST /semester/naik (naik semester satu arah, K-14 / BUG-053 / BUG-112 / BUG-114 / PRM-16)',
    description: 'SQL: sp_naik_semester(uuid), sp_kenaikan_otomatis(uuid), audit_log. Memverifikasi kata sandi dan ketikan nama semester, memindahkan seluruh siswa serentak, mengalihkan semester aktif satu arah, dan mengunci semester lampau.',
  })
  @Roles('ADMIN_JENJANG') @Post('naik') @HttpCode(200)
  naik(@Body() dto: NaikSemesterDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.naikSemester(dto, user, aktor);
  }

  @ApiOperation({ summary: 'PATCH /semester/:id/aktifkan (aktifkan awal; perpindahan selanjutnya lewat POST /semester/naik)', description: 'SQL: semester.' })
  @Roles('ADMIN_JENJANG') @Patch(':id/aktifkan')
  aktifkan(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.svc.aktifkanSemester(id, aktor);
  }
}

@ApiTags('kelas')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('kelas')
@JenjangScope()
export class KelasController {
  constructor(private readonly svc: KelasService, private readonly templateSvc: TemplateKelasService) {}

  @ApiOperation({ summary: 'GET /kelas (list)', description: 'SQL: kelas.' })
  @Roles('ADMIN_JENJANG') @Get()
  list(@Query() q: ListKelasQueryDto) {
    return this.svc.list(q);
  }

  /** Sebelum `:id` supaya tidak tertangkap ParseUUIDPipe. */
  @ApiOperation({ summary: 'GET /kelas/template (daftar template nama rombel)', description: 'SQL: template_kelas. Urut urutan lalu nama_template.' })
  @Roles('ADMIN_JENJANG') @Get('template')
  listTemplate(@Query() q: ListTemplateKelasQueryDto) {
    return this.templateSvc.list(q);
  }

  @ApiOperation({ summary: 'POST /kelas/template (tambah template nama rombel)', description: 'SQL: template_kelas.' })
  @Roles('ADMIN_JENJANG') @Post('template')
  buatTemplate(@Body() dto: CreateTemplateKelasDto, @Aktor() aktor: AktorDb) {
    return this.templateSvc.buat(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /kelas/template/:id (ubah template nama rombel)', description: 'SQL: template_kelas.' })
  @Roles('ADMIN_JENJANG') @Patch('template/:id')
  ubahTemplate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTemplateKelasDto, @Aktor() aktor: AktorDb) {
    return this.templateSvc.ubah(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /kelas/template/:id (hapus template nama rombel)', description: 'SQL: template_kelas.' })
  @Roles('ADMIN_JENJANG') @Delete('template/:id') @HttpCode(200)
  hapusTemplate(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.templateSvc.hapus(id, aktor);
  }

  @ApiOperation({ summary: 'POST /kelas (buat)', description: 'SQL: kelas, ruangan.' })
  @Roles('ADMIN_JENJANG') @Post()
  buat(@Body() dto: CreateKelasDto, @Aktor() aktor: AktorDb) {
    return this.svc.buat(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /kelas/:id (ubah)', description: 'SQL: kelas, ruangan.' })
  @Roles('ADMIN_JENJANG') @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateKelasDto, @Aktor() aktor: AktorDb) {
    return this.svc.ubah(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /kelas/:id (hapus)', description: 'SQL: kelas, rombel.' })
  @Roles('ADMIN_JENJANG') @Delete(':id') @HttpCode(200)
  hapus(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.svc.hapus(id, aktor);
  }
}

@ApiTags('rombel')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('rombel')
@JenjangScope()
export class RombelController {
  constructor(private readonly svc: RombelService) {}

  /** GURU dan WALI_KELAS hanya melihat rombel yang mereka walikan atau ajar (disaring di service); KS, WK, BK membaca semua (BUG-027). */
  @ApiOperation({ summary: 'GET /rombel (list)', description: 'SQL: rombel, kelas, guru, pengampuMapel (saringan GURU/WALI_KELAS; KS, WK, BK baca semua).' })
  // BENDAHARA (GAP-04): pemilih rombel di Generate Tagihan (KSR-05), baca saja. STAF_TU (BUG-077): menempatkan siswa baru ke rombel.
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU_BK', 'GURU', 'WALI_KELAS', 'BENDAHARA', 'STAF_TU') @Get()
  list(@Query() q: ListRombelQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.list(q, user);
  }

  @ApiOperation({
    summary: 'POST /rombel (buat)',
    description: 'SQL: kelas, semester, guru, ruangan, rombel (trigger trg_rombel_kurikulum_default), schema_yayasan.user_roles (WALI_KELAS untuk wali, SEKRETARIS_KELAS untuk akun sekretaris).',
  })
  @Roles('ADMIN_JENJANG') @Post()
  buat(@Body() dto: CreateRombelDto, @Aktor() aktor: AktorDb) {
    return this.svc.buat(dto, aktor);
  }

  /** Sebelum `:id` supaya tidak tertangkap ParseUUIDPipe. */
  @ApiOperation({
    summary: 'GET /rombel/kandidat-sekretaris',
    description: 'SQL: schema_yayasan.users, user_jenjang_access, user_roles, roles; rombel. Akun khusus (tanpa role selain SEKRETARIS_KELAS) ber-akses jenjang ini, untuk form rombel (KEP-25).',
  })
  @Roles('ADMIN_JENJANG') @Get('kandidat-sekretaris')
  kandidatSekretaris() {
    return this.svc.kandidatSekretaris();
  }

  @ApiOperation({
    summary: 'GET /rombel/:id (detail)',
    description: 'SQL: rombel, kelas, guru, pengampuMapel. GURU/WALI_KELAS hanya rombel yang diwalikan atau diajar; selain itu 404 (USL-025).',
  })
  @Roles('ADMIN_JENJANG', 'GURU', 'WALI_KELAS', 'STAF_TU') @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.svc.detail(id, user);
  }

  @ApiOperation({
    summary: 'PATCH /rombel/:id (ubah)',
    description: 'SQL: rombel, guru, ruangan, schema_yayasan.user_roles (WALI_KELAS diberikan ke wali baru, dicabut dari wali lama yang tidak mewalikan rombel lain; SEKRETARIS_KELAS dengan aturan sama untuk id_user_sekretaris).',
  })
  @Roles('ADMIN_JENJANG') @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRombelDto, @Aktor() aktor: AktorDb) {
    return this.svc.ubah(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'GET /rombel/:id/siswa (anggota)',
    description: 'SQL: penempatanSiswa, siswa, rombel. Bawaan hanya penempatan AKTIF (isi awal "Ubah anggota"), urut nomor_urut lalu nama (USL-025).',
  })
  @Roles('ADMIN_JENJANG', 'GURU', 'WALI_KELAS', 'STAF_TU') @Get(':id/siswa')
  anggota(@Param('id', ParseUUIDPipe) id: string, @Query() q: AnggotaRombelQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.anggota(id, q, user);
  }

  @ApiOperation({
    summary: 'PUT /rombel/:id/siswa (setSiswa)',
    description: 'SQL: rombel, kelas, siswa (FOR UPDATE), penempatanSiswa. STAF_TU boleh menempatkan siswa baru (BUG-077, keputusan ACC-3).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU') @Put(':id/siswa')
  setSiswa(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetPenempatanDto, @Aktor() aktor: AktorDb) {
    return this.svc.setSiswa(id, dto, aktor);
  }
}
