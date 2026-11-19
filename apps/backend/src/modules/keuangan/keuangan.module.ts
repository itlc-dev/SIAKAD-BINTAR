import { Module } from '@nestjs/common';
import { KasirController } from './kasir.controller';
import { KasirService } from './kasir.service';
import { KeuanganController } from './keuangan.controller';
import { KeuanganService } from './keuangan.service';
import { TagihanMassalService } from './tagihan-massal.service';

/** Modul `keuangan` (route `/keuangan` dan `/kasir`, CLAUDE.md §7.2). Sprint MVP Putaran 5: SPP, shift, pembayaran. */
@Module({ controllers: [KeuanganController, KasirController], providers: [KeuanganService, KasirService, TagihanMassalService] })
export class KeuanganModule {}
