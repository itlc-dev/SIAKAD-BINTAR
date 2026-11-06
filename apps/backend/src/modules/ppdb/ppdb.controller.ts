import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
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
@Controller('ppdb')
export class PpdbController {
  constructor(private readonly periode: PeriodeService, private readonly pendaftar: PendaftarService, private readonly berkas: BerkasService) {}

  // ─── Periode ──────────────────────────────────────────────────────────────────────────────────

  /** Publik: hanya periode yang sedang dibuka. Admin melihat semuanya lewat `periode/semua`. */
  @Public() @Get('periode')
  periodePublik(@Query() q: ListPeriodePublikQueryDto) {
    return this.periode.publik(q);
  }

  @Roles('ADMIN_JENJANG') @JenjangScope() @Get('periode/semua')
  periodeSemua(@Query() q: ListPeriodeQueryDto) {
    return this.periode.list(q);
  }

  @Roles('ADMIN_JENJANG') @JenjangScope() @Post('periode')
  buatPeriode(@Body() dto: CreatePeriodeDto, @Aktor() aktor: AktorDb) {
    return this.periode.buat(dto, aktor);
  }

  @Roles('ADMIN_JENJANG') @JenjangScope() @Patch('periode/:id')
  ubahPeriode(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePeriodeDto, @Aktor() aktor: AktorDb) {
    return this.periode.ubah(id, dto, aktor);
  }

  // ─── Pendaftar: publik ────────────────────────────────────────────────────────────────────────

  @Public() @Post('pendaftar')
  daftar(@Body() dto: DaftarDto, @Req() req: Request) {
    return this.pendaftar.daftar(dto, req.ip);
  }

  @Public() @Get('pendaftar/lacak')
  lacak(@Query() q: LacakQueryDto, @Req() req: Request) {
    return this.pendaftar.lacak(q, req.ip);
  }

  /** Multipart: `jenis_berkas` dikirim SEBELUM `file`. Aliran berkas dibaca langsung dari `req` (tanpa interceptor multer). */
  @Public() @Post('pendaftar/:id/berkas')
  unggahBerkas(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.berkas.unggah(req, id, req.ip);
  }

  // ─── Pendaftar: admin jenjang ─────────────────────────────────────────────────────────────────

  @Roles('ADMIN_JENJANG') @JenjangScope() @Get('pendaftar')
  list(@Query() q: ListPendaftarQueryDto) {
    return this.pendaftar.list(q);
  }

  @Roles('ADMIN_JENJANG') @JenjangScope() @Get('pendaftar/:id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.pendaftar.detail(id);
  }

  /** NIK utuh, dicatat di audit (`BACA_NIK`). */
  @Roles('ADMIN_JENJANG') @JenjangScope() @Get('pendaftar/:id/nik')
  nik(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.pendaftar.bacaNik(id, aktor);
  }

  @Roles('ADMIN_JENJANG') @JenjangScope() @Post('pendaftar/:id/seleksi')
  seleksi(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SeleksiDto, @Aktor() aktor: AktorDb) {
    return this.pendaftar.seleksi(id, dto, aktor);
  }

  @Roles('ADMIN_JENJANG') @JenjangScope() @Post('pendaftar/:id/finalisasi')
  finalisasi(@Param('id', ParseUUIDPipe) id: string, @Body() dto: FinalisasiDto, @Aktor() aktor: AktorDb) {
    return this.pendaftar.finalisasi(id, dto, aktor);
  }

  @Roles('ADMIN_JENJANG') @JenjangScope() @Patch('berkas/:id/verifikasi')
  verifikasiBerkas(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VerifikasiBerkasDto, @Aktor() aktor: AktorDb) {
    return this.berkas.verifikasi(id, dto, aktor);
  }
}
