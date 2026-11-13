import { FiturDikunci } from '../../common/guards/fitur-dikunci.guard';
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Request } from 'express';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { JenjangScope, Public, Roles } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { BerkasService } from './berkas.service';
import {
  CreatePeriodeDto, DaftarDto, FinalisasiDto, LacakQueryDto, ListPendaftarQueryDto, ListPeriodePublikQueryDto, ListPeriodeQueryDto,
  SeleksiDto, UpdatePeriodeDto, VerifikasiBerkasDto,
} from './ppdb.dto';
import { PendaftarService } from './pendaftar.service';
import { PeriodeService } from './periode.service';

/**
 * Satu controller untuk seluruh `/ppdb`, supaya urutan route terkendali: `pendaftar/lacak` (publik) harus dideklarasikan
 * sebelum `pendaftar/:id` (admin), kalau tidak "lacak" ditolak ParseUUIDPipe.
 *
 * Dua jenis route: @Public() (calon siswa, tanpa token, dibatasi laju) dan admin (@Roles + @JenjangScope(): wajib X-Jenjang dan
 * hak ke jenjang itu; SUPER_ADMIN lolos semua @Roles()). Admin PPDB bekerja per jenjang, jadi data yayasan selalu disaring ke
 * jenjang aktif.
 */
@ApiTags('ppdb')
@ApiSecurity(SKEMA_JENJANG)
@FiturDikunci() // SCOPE.md §3: PPDB dikunci sampai diskusi dengan sekolah
@Controller('ppdb')
export class PpdbController {
  constructor(private readonly periode: PeriodeService, private readonly pendaftar: PendaftarService, private readonly berkas: BerkasService) {}

  // ─── Periode ──────────────────────────────────────────────────────────────────────────────────

  /** Publik: hanya periode yang sedang dibuka. Admin melihat semuanya lewat `periode/semua`. */
  @ApiOperation({ summary: 'GET /ppdb/periode (periodePublik)', description: 'SQL: ppdb_periode, unit_jenjang, ppdb_pendaftar (jumlah pendaftar dan kuota terpakai). Hanya periode DIBUKA.' })
  @Public() @Get('periode')
  periodePublik(@Query() q: ListPeriodePublikQueryDto) {
    return this.periode.publik(q);
  }

  @ApiOperation({ summary: 'GET /ppdb/periode/semua (periodeSemua)', description: 'SQL: ppdb_periode, unit_jenjang, ppdb_pendaftar (jumlah pendaftar dan kuota terpakai).' })
  @ApiBearerAuth(SKEMA_BEARER)
  @Roles('ADMIN_JENJANG') @JenjangScope() @Get('periode/semua')
  periodeSemua(@Query() q: ListPeriodeQueryDto) {
    return this.periode.list(q);
  }

  @ApiOperation({ summary: 'POST /ppdb/periode (buatPeriode)', description: 'SQL: unit_jenjang, ppdb_periode.' })
  @ApiBearerAuth(SKEMA_BEARER)
  @Roles('ADMIN_JENJANG') @JenjangScope() @Post('periode')
  buatPeriode(@Body() dto: CreatePeriodeDto, @Aktor() aktor: AktorDb) {
    return this.periode.buat(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /ppdb/periode/:id (ubahPeriode)', description: 'SQL: ppdb_periode (FOR UPDATE), unit_jenjang, ppdb_pendaftar (kuota terpakai).' })
  @ApiBearerAuth(SKEMA_BEARER)
  @Roles('ADMIN_JENJANG') @JenjangScope() @Patch('periode/:id')
  ubahPeriode(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePeriodeDto, @Aktor() aktor: AktorDb) {
    return this.periode.ubah(id, dto, aktor);
  }

  // ─── Pendaftar: publik ────────────────────────────────────────────────────────────────────────

  @ApiOperation({ summary: 'POST /ppdb/pendaftar (daftar)', description: 'SQL: ppdb_periode, unit_jenjang, ppdb_pendaftar (nomor dari seq_ppdb_pendaftaran, NIK pgp_sym_encrypt + HMAC).' })
  @Public() @Post('pendaftar')
  daftar(@Body() dto: DaftarDto, @Req() req: Request) {
    return this.pendaftar.daftar(dto, req.ip);
  }

  @ApiOperation({ summary: 'GET /ppdb/pendaftar/lacak (lacak)', description: 'SQL: ppdb_pendaftar (hanya status_pendaftaran).' })
  @Public() @Get('pendaftar/lacak')
  lacak(@Query() q: LacakQueryDto, @Req() req: Request) {
    return this.pendaftar.lacak(q, req.ip);
  }

  /** Multipart: `jenis_berkas` dikirim SEBELUM `file`. Aliran berkas dibaca langsung dari `req` (tanpa interceptor multer). */
  @ApiOperation({ summary: 'POST /ppdb/pendaftar/:id/berkas (unggahBerkas)', description: 'SQL: ppdb_pendaftar (FOR UPDATE), ppdb_periode, unit_jenjang, ppdb_berkas, storage_objects.' })
  @Public() @Post('pendaftar/:id/berkas')
  unggahBerkas(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.berkas.unggah(req, id, req.ip);
  }

  // ─── Pendaftar: admin jenjang ─────────────────────────────────────────────────────────────────

  @ApiOperation({ summary: 'GET /ppdb/pendaftar (list)', description: 'SQL: ppdb_pendaftar, ppdb_periode, unit_jenjang, ppdb_berkas (status verifikasi).' })
  @ApiBearerAuth(SKEMA_BEARER)
  @Roles('ADMIN_JENJANG') @JenjangScope() @Get('pendaftar')
  list(@Query() q: ListPendaftarQueryDto) {
    return this.pendaftar.list(q);
  }

  @ApiOperation({ summary: 'GET /ppdb/pendaftar/:id (detail)', description: 'SQL: ppdb_pendaftar (NIK tersamar), ppdb_periode, unit_jenjang, ppdb_berkas, storage_objects, ppdb_seleksi.' })
  @ApiBearerAuth(SKEMA_BEARER)
  @Roles('ADMIN_JENJANG') @JenjangScope() @Get('pendaftar/:id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.pendaftar.detail(id);
  }

  /** NIK utuh, dicatat di audit (`BACA_NIK`). */
  @ApiOperation({ summary: 'GET /ppdb/pendaftar/:id/nik (nik)', description: 'SQL: ppdb_pendaftar, audit_log.' })
  @ApiBearerAuth(SKEMA_BEARER)
  @Roles('ADMIN_JENJANG') @JenjangScope() @Get('pendaftar/:id/nik')
  nik(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.pendaftar.bacaNik(id, aktor);
  }

  @ApiOperation({ summary: 'POST /ppdb/pendaftar/:id/seleksi (seleksi)', description: 'SQL: ppdb_pendaftar, ppdb_periode (FOR UPDATE), unit_jenjang, ppdb_berkas, ppdb_seleksi.' })
  @ApiBearerAuth(SKEMA_BEARER)
  @Roles('ADMIN_JENJANG') @JenjangScope() @Post('pendaftar/:id/seleksi')
  seleksi(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SeleksiDto, @Aktor() aktor: AktorDb) {
    return this.pendaftar.seleksi(id, dto, aktor);
  }

  @ApiOperation({ summary: 'POST /ppdb/pendaftar/:id/finalisasi (finalisasi)', description: 'SQL: sp_finalisasi_ppdb.' })
  @ApiBearerAuth(SKEMA_BEARER)
  @Roles('ADMIN_JENJANG') @JenjangScope() @Post('pendaftar/:id/finalisasi')
  finalisasi(@Param('id', ParseUUIDPipe) id: string, @Body() dto: FinalisasiDto, @Aktor() aktor: AktorDb) {
    return this.pendaftar.finalisasi(id, dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /ppdb/berkas/:id/verifikasi (verifikasiBerkas)', description: 'SQL: ppdb_berkas (FOR UPDATE), ppdb_pendaftar, ppdb_periode, unit_jenjang.' })
  @ApiBearerAuth(SKEMA_BEARER)
  @Roles('ADMIN_JENJANG') @JenjangScope() @Patch('berkas/:id/verifikasi')
  verifikasiBerkas(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VerifikasiBerkasDto, @Aktor() aktor: AktorDb) {
    return this.berkas.verifikasi(id, dto, aktor);
  }
}
