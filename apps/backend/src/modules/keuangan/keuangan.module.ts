import { Module } from '@nestjs/common';
import { KasirController } from './kasir.controller';
import { KasirService } from './kasir.service';
import { KeuanganController } from './keuangan.controller';
import { KeuanganService } from './keuangan.service';
import { LaporanKeuanganService } from './laporan-keuangan.service';
import { TagihanMassalService } from './tagihan-massal.service';

/** Modul `keuangan` (route `/keuangan` dan `/kasir`, CLAUDE.md §7.2). SPP, shift, pembayaran, generate massal, dan laporan unit. */
@Module({
  controllers: [KeuanganController, KasirController],
  providers: [KeuanganService, KasirService, TagihanMassalService, LaporanKeuanganService],
})
export class KeuanganModule {}
