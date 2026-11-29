import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { Authenticated, CurrentUser, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  CariEksemplarQueryDto,
  CreateBukuDto,
  CreateEksemplarDto,
  CreateKategoriBukuDto,
  CreatePeminjamanDto,
  ImportBukuDto,
  KembalikanPeminjamanDto,
  ListBukuQueryDto,
  ListKategoriBukuQueryDto,
  ListPeminjamQueryDto,
  ListPeminjamanQueryDto,
  ListPeminjamanSayaQueryDto,
  UpdateBukuDto,
  UpdateEksemplarDto,
  UpdateKategoriBukuDto,
} from './perpustakaan.dto';
import { PerpustakaanService } from './perpustakaan.service';

/**
 * Route yayasan [Y] Perpustakaan Yayasan (S2 / F3-04; tanpa @JenjangScope()).
 * Mendukung portal terpusat `perpustakaan.` (role global PUSTAKAWAN/SUPER_ADMIN + OPAC untuk seluruh pengguna login)
 * serta pengelolaan dari unit (STAF_TU / ADMIN_JENJANG dengan header X-Jenjang).
 */
@ApiTags('perpustakaan')
@ApiBearerAuth(SKEMA_BEARER)
@Controller('perpustakaan')
export class PerpustakaanController {
  constructor(private readonly svc: PerpustakaanService) {}

  @ApiOperation({
    summary: 'GET /perpustakaan/ringkasan (ringkasan)',
    description: 'SQL: schema_yayasan.kategori_buku, buku, peminjaman. Statistik dasbor Perpustakaan Yayasan.',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH')
  @Get('ringkasan')
  ringkasan() {
    return this.svc.ringkasan();
  }

  // ─── Kategori Buku ───────────────────────────────────────────────

  @ApiOperation({
    summary: 'GET /perpustakaan/kategori (daftarKategori)',
    description: 'SQL: schema_yayasan.kategori_buku. Daftar kategori buku katalog OPAC (semua user login).',
  })
  @Authenticated()
  @Get('kategori')
  daftarKategori(@Query() q: ListKategoriBukuQueryDto) {
    return this.svc.daftarKategori(q);
  }

  @ApiOperation({
    summary: 'POST /perpustakaan/kategori (buatKategori)',
    description: 'SQL: schema_yayasan.kategori_buku, audit_log. Menambah kategori buku perpustakaan.',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG')
  @Post('kategori')
  buatKategori(@Body() dto: CreateKategoriBukuDto, @Aktor() aktor: AktorDb) {
    return this.svc.buatKategori(dto, aktor);
  }

  @ApiOperation({
    summary: 'PATCH /perpustakaan/kategori/:id (ubahKategori)',
    description: 'SQL: schema_yayasan.kategori_buku, audit_log. Memperbarui kategori buku.',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG')
  @Patch('kategori/:id')
  ubahKategori(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateKategoriBukuDto, @Aktor() aktor: AktorDb) {
    return this.svc.ubahKategori(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'DELETE /perpustakaan/kategori/:id (hapusKategori)',
    description: 'SQL: schema_yayasan.kategori_buku, audit_log. Menghapus kategori buku (409 bila masih dipakai).',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG')
  @Delete('kategori/:id')
  @HttpCode(200)
  hapusKategori(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.svc.hapusKategori(id, aktor);
  }

  // ─── Katalog Buku & Eksemplar ────────────────────────────────────

  @ApiOperation({
    summary: 'GET /perpustakaan/buku (daftarBuku)',
    description: 'SQL: schema_yayasan.buku, kategori_buku. Katalog OPAC lintas jenjang untuk seluruh pengguna login.',
  })
  @Authenticated()
  @Get('buku')
  daftarBuku(@Query() q: ListBukuQueryDto) {
    return this.svc.daftarBuku(q);
  }

  @ApiOperation({
    summary: 'GET /perpustakaan/buku/:id (detailBuku)',
    description: 'SQL: schema_yayasan.buku, kategori_buku, eksemplar_buku. Detail buku dan daftar eksemplar.',
  })
  @Authenticated()
  @Get('buku/:id')
  detailBuku(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.detailBuku(id);
  }

  @ApiOperation({
    summary: 'POST /perpustakaan/buku (buatBuku)',
    description: 'SQL: schema_yayasan.buku, audit_log. Menambahkan judul buku baru ke katalog perpustakaan.',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG')
  @Post('buku')
  buatBuku(@Body() dto: CreateBukuDto, @Aktor() aktor: AktorDb) {
    return this.svc.buatBuku(dto, aktor);
  }

  @ApiOperation({
    summary: 'PATCH /perpustakaan/buku/:id (ubahBuku)',
    description: 'SQL: schema_yayasan.buku, audit_log. Memperbarui metadata buku.',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG')
  @Patch('buku/:id')
  ubahBuku(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBukuDto, @Aktor() aktor: AktorDb) {
    return this.svc.ubahBuku(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'POST /perpustakaan/buku/:id/eksemplar (tambahEksemplar)',
    description: 'SQL: schema_yayasan.eksemplar_buku, trg_sinkron_jumlah_buku. Menambah eksemplar fisik dan menyinkronkan jumlah buku.',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG')
  @Post('buku/:id/eksemplar')
  tambahEksemplar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateEksemplarDto, @Aktor() aktor: AktorDb) {
    return this.svc.tambahEksemplar(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'GET /perpustakaan/eksemplar/cari (cariEksemplar)',
    description: 'SQL: schema_yayasan.eksemplar_buku, buku, peminjaman. Pencarian eksemplar lewat query kode (aman untuk barcode berisi garis miring "/").',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG')
  @Get('eksemplar/cari')
  cariEksemplar(@Query() q: CariEksemplarQueryDto) {
    return this.svc.cariEksemplarByKode(q.kode);
  }

  @ApiOperation({
    summary: 'GET /perpustakaan/eksemplar/kode/:kode (cariEksemplarByKode)',
    description: 'SQL: schema_yayasan.eksemplar_buku, buku, peminjaman. Pencarian eksemplar berdasarkan kode barcode meja sirkulasi (ADM-32).',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG')
  @Get('eksemplar/kode/:kode')
  cariEksemplarByKode(@Param('kode') kode: string) {
    return this.svc.cariEksemplarByKode(kode);
  }

  @ApiOperation({
    summary: 'PATCH /perpustakaan/eksemplar/:id (ubahEksemplar)',
    description: 'SQL: schema_yayasan.eksemplar_buku, trg_sinkron_jumlah_buku. Memperbarui kondisi atau status eksemplar yang tidak sedang dipinjam.',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG')
  @Patch('eksemplar/:id')
  ubahEksemplar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEksemplarDto, @Aktor() aktor: AktorDb) {
    return this.svc.ubahEksemplar(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'POST /perpustakaan/import (importBuku)',
    description: 'SQL: schema_yayasan.kategori_buku, buku, eksemplar_buku. Impor massal katalog buku beserta eksemplar awal.',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG')
  @Post('import')
  importBuku(@Body() dto: ImportBukuDto, @Aktor() aktor: AktorDb) {
    return this.svc.importBuku(dto, aktor);
  }

  // ─── Sirkulasi Peminjaman & Bebas Pustaka ────────────────────────

  @ApiOperation({
    summary: 'GET /perpustakaan/peminjam (daftarPeminjam)',
    description: 'SQL: schema_yayasan.users, user_jenjang_access, user_roles, peminjaman. Pencarian peminjam lintas jenjang (siswa, guru, tendik) untuk meja sirkulasi.',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH')
  @Get('peminjam')
  daftarPeminjam(@Query() q: ListPeminjamQueryDto) {
    return this.svc.daftarPeminjam(q);
  }

  @ApiOperation({
    summary: 'GET /perpustakaan/peminjaman/saya (peminjamanSaya)',
    description: 'SQL: schema_yayasan.peminjaman, eksemplar_buku, buku. Daftar pinjaman aktif & riwayat milik pengguna login (SO-07).',
  })
  @Authenticated()
  @Get('peminjaman/saya')
  peminjamanSaya(@Query() q: ListPeminjamanSayaQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.peminjamanSaya(q, user);
  }

  @ApiOperation({
    summary: 'GET /perpustakaan/peminjaman (daftarPeminjaman)',
    description: 'SQL: schema_yayasan.peminjaman, users, unit_jenjang, eksemplar_buku, buku. Daftar sirkulasi peminjaman lintas jenjang (ADM-32).',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH')
  @Get('peminjaman')
  daftarPeminjaman(@Query() q: ListPeminjamanQueryDto) {
    return this.svc.daftarPeminjaman(q);
  }

  @ApiOperation({
    summary: 'GET /perpustakaan/bebas-pustaka/:id_user (bebasPustaka)',
    description: 'SQL: schema_yayasan.users, peminjaman. Rekap status bebas pustaka pengguna untuk keperluan mutasi/kelulusan (S2).',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH')
  @Get('bebas-pustaka/:id_user')
  bebasPustaka(@Param('id_user', ParseUUIDPipe) idUser: string) {
    return this.svc.bebasPustaka(idUser);
  }

  @ApiOperation({
    summary: 'POST /perpustakaan/pinjam (pinjam)',
    description: 'SQL: schema_yayasan.eksemplar_buku (FOR UPDATE), peminjaman, trg_sinkron_jumlah_buku. Mencatat peminjaman buku baru (ADM-32).',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG')
  @Post('pinjam')
  pinjam(@Body() dto: CreatePeminjamanDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.pinjam(dto, user, aktor);
  }

  @ApiOperation({
    summary: 'POST /perpustakaan/peminjaman/:id/kembali (kembali)',
    description: 'SQL: schema_yayasan.peminjaman (FOR UPDATE), eksemplar_buku, trg_sinkron_jumlah_buku. Mencatat pengembalian dan denda keterlambatan (ADM-32).',
  })
  @Roles('PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG')
  @Post('peminjaman/:id/kembali')
  @HttpCode(200)
  kembali(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: KembalikanPeminjamanDto,
    @CurrentUser() user: AuthUser,
    @Aktor() aktor: AktorDb,
  ) {
    return this.svc.kembali(id, dto, user, aktor);
  }
}
