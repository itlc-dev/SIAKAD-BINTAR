import { Module } from '@nestjs/common';
import { DispensasiService } from './dispensasi.service';
import { PeriodeUjianService } from './periode.service';
import { UjianController } from './ujian.controller';
import { UjianService } from './ujian.service';

/** Modul `ujian` (route `/ujian`, CLAUDE.md §7.2). Sprint MVP Putaran 5: status dan cetak kartu ujian. */
@Module({ controllers: [UjianController], providers: [UjianService, DispensasiService, PeriodeUjianService] })
export class UjianModule {}
