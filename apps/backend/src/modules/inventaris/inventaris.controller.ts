import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { JenjangScope, Roles } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { CreateAsetDto, ListAsetQueryDto, UpdateAsetDto } from './aset.dto';
import { AsetService } from './aset.service';
import { CreateKategoriAsetDto, ListKategoriAsetQueryDto, UpdateKategoriAsetDto } from './kategori.dto';
import { KategoriAsetService } from './kategori.service';
import { CreatePemeliharaanDto, ListPemeliharaanQueryDto } from './pemeliharaan.dto';
import { PemeliharaanService } from './pemeliharaan.service';

/** Route jenjang: wajib X-Jenjang dan hak akses ke jenjang itu. Kategori dan pemeliharaan hanya TU dan AJ; aset boleh dibaca KS. */
@ApiTags('inventaris')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('inventaris')
@JenjangScope()
export class InventarisController {
  constructor(
    private readonly kategori: KategoriAsetService,
    private readonly aset: AsetService,
    private readonly pemeliharaan: PemeliharaanService,
  ) {}

  // ─── Kategori ──────────────────────────────────────────────────────────────────────────────────

  @ApiOperation({ summary: 'GET /inventaris/kategori (list)', description: 'SQL: kategori_aset.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Get('kategori')
  listKategori(@Query() q: ListKategoriAsetQueryDto) {
    return this.kategori.list(q);
  }

  @ApiOperation({ summary: 'POST /inventaris/kategori (create)', description: 'SQL: kategori_aset.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Post('kategori')
  createKategori(@Body() dto: CreateKategoriAsetDto, @Aktor() aktor: AktorDb) {
    return this.kategori.create(dto, aktor);
  }

  // ─── Aset ──────────────────────────────────────────────────────────────────────────────────────

  @ApiOperation({ summary: 'PATCH /inventaris/kategori/:id (update)', description: 'SQL: kategori_aset. BUG-088. Kode ganda 409.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Patch('kategori/:id')
  ubahKategori(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateKategoriAsetDto, @Aktor() aktor: AktorDb) {
    return this.kategori.ubah(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /inventaris/kategori/:id', description: 'SQL: kategori_aset, inventaris_aset. BUG-088. 409 bila masih dipakai aset.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Delete('kategori/:id') @HttpCode(200)
  hapusKategori(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.kategori.hapus(id, aktor);
  }

  @ApiOperation({ summary: 'GET /inventaris/aset (list)', description: 'SQL: inventaris_aset, kategori_aset, ruangan.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH') @Get('aset')
  listAset(@Query() q: ListAsetQueryDto) {
    return this.aset.list(q);
  }

  @ApiOperation({ summary: 'GET /inventaris/aset/:id (get)', description: 'SQL: inventaris_aset, kategori_aset, ruangan.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH') @Get('aset/:id')
  getAset(@Param('id', ParseUUIDPipe) id: string) {
    return this.aset.get(id);
  }

  @ApiOperation({ summary: 'POST /inventaris/aset (create)', description: 'SQL: inventaris_aset, kategori_aset, ruangan.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Post('aset')
  createAset(@Body() dto: CreateAsetDto, @Aktor() aktor: AktorDb) {
    return this.aset.create(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /inventaris/aset/:id (update)', description: 'SQL: inventaris_aset, kategori_aset, ruangan.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Patch('aset/:id')
  updateAset(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAsetDto, @Aktor() aktor: AktorDb) {
    return this.aset.update(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /inventaris/aset/:id (remove)', description: 'SQL: inventaris_aset.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Delete('aset/:id') @HttpCode(200)
  removeAset(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.aset.remove(id, aktor);
  }

  // ─── Pemeliharaan ──────────────────────────────────────────────────────────────────────────────

  @ApiOperation({ summary: 'GET /inventaris/aset/:id/pemeliharaan (list)', description: 'SQL: pemeliharaan_aset, inventaris_aset, staf.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Get('aset/:id/pemeliharaan')
  listPemeliharaan(@Param('id', ParseUUIDPipe) id: string, @Query() q: ListPemeliharaanQueryDto) {
    return this.pemeliharaan.list(id, q);
  }

  @ApiOperation({ summary: 'POST /inventaris/aset/:id/pemeliharaan (create)', description: 'SQL: pemeliharaan_aset, inventaris_aset, staf.' })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Post('aset/:id/pemeliharaan')
  createPemeliharaan(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreatePemeliharaanDto, @Aktor() aktor: AktorDb) {
    return this.pemeliharaan.create(id, dto, aktor);
  }
}
