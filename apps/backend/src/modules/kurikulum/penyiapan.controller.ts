import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { JenjangScope, Roles } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  CreateKurikulumBerlakuDto, ListIntervalPredikatQueryDto, ListKurikulumBerlakuQueryDto, ReplaceIntervalPredikatDto, UpdateKurikulumBerlakuDto,
} from './penyiapan.dto';
import { PenyiapanService } from './penyiapan.service';

/**
 * Penyiapan tahun ajaran baru (BUG-106). Mengatur: ADMIN_JENJANG, WAKIL_KEPALA_SEKOLAH. Membaca kurikulum berlaku: ditambah
 * KEPALA_SEKOLAH dan WALI_KELAS (ADM-45, WLK lihat). SUPER_ADMIN lolos semua.
 */
@ApiTags('kurikulum')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('kurikulum')
@JenjangScope()
export class PenyiapanController {
  constructor(private readonly svc: PenyiapanService) {}

  @ApiOperation({
    summary: 'GET /kurikulum/berlaku (list)',
    description: 'SQL: kurikulum_berlaku (+ nama dari schema_yayasan.kurikulum). Default kurikulum rombel baru per tahun ajaran, tingkat, peminatan (trg_rombel_kurikulum_default).',
  })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'WALI_KELAS') @Get('berlaku')
  listBerlaku(@Query() q: ListKurikulumBerlakuQueryDto) {
    return this.svc.listBerlaku(q);
  }

  @ApiOperation({ summary: 'GET /kurikulum/berlaku/pilihan', description: 'SQL: schema_yayasan.kurikulum. Pilihan kurikulum untuk form ADM-45 (baca saja).' })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'WALI_KELAS') @Get('berlaku/pilihan')
  pilihan() {
    return this.svc.pilihanKurikulum();
  }

  @ApiOperation({
    summary: 'POST /kurikulum/berlaku (buat)',
    description: 'SQL: kurikulum_berlaku (UNIQUE tahun ajaran + tingkat + peminatan). Rombel yang sudah ada tidak berubah.',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('berlaku')
  buat(@Body() dto: CreateKurikulumBerlakuDto, @Aktor() aktor: AktorDb) {
    return this.svc.buatBerlaku(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /kurikulum/berlaku/:id (ubah)', description: 'SQL: kurikulum_berlaku. Hanya kurikulumnya yang bisa diganti.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Patch('berlaku/:id')
  ubah(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateKurikulumBerlakuDto, @Aktor() aktor: AktorDb) {
    return this.svc.ubahBerlaku(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'GET /kurikulum/interval-predikat (list)',
    description: 'SQL: interval_predikat. Rentang umum satu semester (tanpa pengecualian per mapel atau tingkat), urut nilai tertinggi.',
  })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH') @Get('interval-predikat')
  listInterval(@Query() q: ListIntervalPredikatQueryDto) {
    return this.svc.listInterval(q);
  }

  @ApiOperation({
    summary: 'PUT /kurikulum/interval-predikat (ganti)',
    description: 'SQL: interval_predikat + EXCLUDE ex_interval_predikat_tumpang (tumpang tindih = 409). Mengganti seluruh rentang umum semester dalam satu transaksi; rentang harus utuh 0-100 tanpa celah.',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Put('interval-predikat')
  ganti(@Body() dto: ReplaceIntervalPredikatDto, @Aktor() aktor: AktorDb) {
    return this.svc.gantiInterval(dto, aktor);
  }
}
