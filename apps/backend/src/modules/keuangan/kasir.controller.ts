import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { IDEMPOTENCY_KEY_HEADER, IDEMPOTENT_REPLAYED_HEADER } from '@siakad/shared-types';
import type { Response } from 'express';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { KasirService } from './kasir.service';
import { BayarDto, BukaShiftDto, CariSiswaKasirQueryDto, TutupShiftDto } from './keuangan.dto';
import { KeuanganService } from './keuangan.service';

/** Route `/kasir` (F4-05 MVP, sprint Putaran 5): shift, pencarian siswa, dan pembayaran ber-`Idempotency-Key`. */
@ApiTags('kasir')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('kasir')
@JenjangScope()
export class KasirController {
  constructor(private readonly kasir: KasirService, private readonly keuangan: KeuanganService) {}

  @ApiOperation({ summary: 'GET /kasir/shift/aktif', description: 'SQL: staf, shift_kasir, pembayaran. Shift BUKA milik petugas (null bila belum ada) + 10 pembayaran terakhir.' })
  @Roles('KASIR') @Get('shift/aktif')
  shiftAktif(@CurrentUser() user: AuthUser) {
    return this.kasir.shiftAktif(user);
  }

  @ApiOperation({ summary: 'POST /kasir/shift/buka', description: 'SQL: shift_kasir (advisory lock per petugas). Sudah ada shift BUKA = 409.' })
  @Roles('KASIR') @Post('shift/buka')
  bukaShift(@Body() dto: BukaShiftDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.kasir.bukaShift(dto, user, aktor);
  }

  @ApiOperation({
    summary: 'POST /kasir/shift/:id/tutup',
    description: 'SQL: shift_kasir FOR UPDATE, laporan_keuangan_harian. Hanya shift sendiri yang BUKA. Selisih kas tanpa catatan = 422.',
  })
  @Roles('KASIR') @Post('shift/:id/tutup') @HttpCode(200)
  tutupShift(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TutupShiftDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.kasir.tutupShift(id, dto, user, aktor);
  }

  @ApiOperation({ summary: 'GET /kasir/siswa', description: 'SQL: siswa, penempatan_siswa, tagihan_spp. GAP-04: cari siswa aktif (nama, NIS, NISN) + total tunggakan, maksimal 20.' })
  @Roles('KASIR', 'BENDAHARA') @Get('siswa')
  cariSiswa(@Query() q: CariSiswaKasirQueryDto) {
    return this.keuangan.cariSiswa(q);
  }

  @ApiOperation({
    summary: 'POST /kasir/pembayaran',
    description: 'SQL: sp_bayar_tagihan (SECURITY DEFINER) per item urut id_tagihan, idempotency_key; satu transaksi. Header Idempotency-Key wajib (16-64 [A-Za-z0-9_-], tanpa header 400). Kunci + isi sama = respons tersimpan + Idempotent-Replayed: true; isi beda = 422.',
  })
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: true, description: '16-64 karakter [A-Za-z0-9_-], unik per petugas, TTL 24 jam' })
  @Roles('KASIR') @Post('pembayaran')
  async bayar(
    @Body() dto: BayarDto, @Headers('idempotency-key') kunci: string | undefined, @CurrentUser() user: AuthUser,
    @Aktor() aktor: AktorDb, @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const r = await this.kasir.bayar(dto, kunci, user, aktor);
      if (r.replay) res.setHeader(IDEMPOTENT_REPLAYED_HEADER, 'true');
      res.status(r.status);
      return r.hasil;
    } catch (e) {
      if ((e as { replay?: boolean }).replay) res.setHeader(IDEMPOTENT_REPLAYED_HEADER, 'true');
      throw e;
    }
  }

  @ApiOperation({
    summary: 'GET /kasir/pembayaran/:id/kwitansi',
    description: 'SQL: pembayaran, tagihan_spp, jenis_tagihan, semester, siswa, rombel, staf, schema_yayasan.master_yayasan/unit_jenjang. BUG-073: data kwitansi 1 halaman; SIS/ORT hanya miliknya (403).',
  })
  @Roles('KASIR', 'BENDAHARA', 'ADMIN_JENJANG', 'SISWA', 'ORANG_TUA') @Get('pembayaran/:id/kwitansi')
  kwitansi(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.kasir.kwitansi(id, user);
  }
}
