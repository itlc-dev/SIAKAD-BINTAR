import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  CreateSuratDto,
  CreateTemplateSuratDto,
  ListSuratQueryDto,
  ListSuratSayaQueryDto,
  ListTemplateSuratQueryDto,
  UpdateSuratDto,
  UpdateTemplateSuratDto,
} from './surat.dto';
import { SuratService } from './surat.service';

/** Route Surat Digital (F5-03 / N7 / R6): wajib X-Jenjang. SUPER_ADMIN otomatis lolos semua @Roles(). */
@ApiTags('surat')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('surat')
@JenjangScope()
export class SuratController {
  constructor(private readonly surat: SuratService) {}

  // ─── Template Surat (ADM-27): dideklarasikan sebelum `:id` agar tidak tertangkap ParseUUIDPipe. ───

  @ApiOperation({
    summary: 'GET /surat/template (daftarTemplate)',
    description: 'SQL: template_surat. Daftar template HTML surat sekolah (ADM-27, ADM-28).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH')
  @Get('template')
  daftarTemplate(@Query() q: ListTemplateSuratQueryDto) {
    return this.surat.daftarTemplate(q);
  }

  @ApiOperation({
    summary: 'GET /surat/template/:id (detailTemplate)',
    description: 'SQL: template_surat. Detail satu template surat (ADM-27).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH')
  @Get('template/:id')
  detailTemplate(@Param('id', ParseUUIDPipe) id: string) {
    return this.surat.detailTemplate(id);
  }

  @ApiOperation({
    summary: 'POST /surat/template (buatTemplate)',
    description: 'SQL: template_surat. Membuat template HTML surat baru dengan sanitasi server (ADM-27).',
  })
  @Roles('ADMIN_JENJANG')
  @Post('template')
  buatTemplate(@Body() dto: CreateTemplateSuratDto, @Aktor() aktor: AktorDb) {
    return this.surat.buatTemplate(dto, aktor);
  }

  @ApiOperation({
    summary: 'PATCH /surat/template/:id (ubahTemplate)',
    description: 'SQL: template_surat. Memperbarui isi atau status aktif template surat (ADM-27).',
  })
  @Roles('ADMIN_JENJANG')
  @Patch('template/:id')
  ubahTemplate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTemplateSuratDto, @Aktor() aktor: AktorDb) {
    return this.surat.ubahTemplate(id, dto, aktor);
  }

  // ─── Portal Siswa/Ortu (SO-08): dideklarasikan sebelum `:id`. ───

  @ApiOperation({
    summary: 'GET /surat/saya (saya)',
    description: 'SQL: surat_digital, template_surat, siswa, siswa_ortu. Daftar surat DITANDATANGANI milik siswa/anak (SO-08).',
  })
  @Roles('SISWA', 'ORANG_TUA')
  @Get('saya')
  saya(@Query() q: ListSuratSayaQueryDto, @CurrentUser() user: AuthUser) {
    return this.surat.saya(q, user);
  }

  // ─── Manajemen & Penandatanganan Surat (ADM-28, ADM-29) ───

  @ApiOperation({
    summary: 'GET /surat (daftar)',
    description: 'SQL: surat_digital, template_surat, siswa, guru. Daftar surat digital unit dengan filter status/jenis (ADM-28, ADM-29).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH')
  @Get()
  daftar(@Query() q: ListSuratQueryDto) {
    return this.surat.daftar(q);
  }

  @ApiOperation({
    summary: 'GET /surat/:id (detail)',
    description: 'SQL: surat_digital, template_surat, siswa, guru. Detail dan pratinjau HTML surat digital (ADM-28, ADM-29, SO-08).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'SISWA', 'ORANG_TUA')
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.surat.detail(id, user);
  }

  @ApiOperation({
    summary: 'GET /surat/:id/pdf (bukaPdf)',
    description: 'SQL: surat_digital; schema_yayasan.storage_objects. Mengalirkan berkas PDF surat resmi bertanda tangan QR (ADM-28, SO-08).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'SISWA', 'ORANG_TUA')
  @Get(':id/pdf')
  bukaPdf(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.surat.bukaPdf(id, user);
  }

  @ApiOperation({
    summary: 'POST /surat (buat)',
    description: 'SQL: surat_digital, template_surat, siswa, mutasi_siswa. Membuat draf surat digital baru (ADM-28).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU')
  @Post()
  buat(@Body() dto: CreateSuratDto, @Aktor() aktor: AktorDb) {
    return this.surat.buat(dto, aktor);
  }

  @ApiOperation({
    summary: 'PATCH /surat/:id (ubah)',
    description: 'SQL: surat_digital, template_surat, siswa. Memperbarui draf surat (423 bila terkunci, 409 bila bukan DRAFT) (ADM-28).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU')
  @Patch(':id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSuratDto, @Aktor() aktor: AktorDb) {
    return this.surat.ubah(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'POST /surat/:id/ajukan (ajukan)',
    description: 'SQL: surat_digital (FOR UPDATE + pg_advisory_xact_lock). Menerbitkan nomor surat unik dan mengubah status DRAFT ke DIAJUKAN (ADM-28).',
  })
  @Roles('ADMIN_JENJANG', 'STAF_TU')
  @Post(':id/ajukan')
  @HttpCode(200)
  ajukan(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.surat.ajukan(id, aktor);
  }

  @ApiOperation({
    summary: 'POST /surat/:id/tanda-tangan (tandaTangani)',
    description: 'SQL: surat_digital (FOR UPDATE), guru; schema_yayasan.storage_objects. Mengunci surat, membubuhkan tanda tangan HMAC QR, dan mengantrekan PDF (ADM-29).',
  })
  @Roles('KEPALA_SEKOLAH')
  @Post(':id/tanda-tangan')
  @HttpCode(200)
  tandaTangani(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.surat.tandaTangani(id, user, aktor);
  }
}
