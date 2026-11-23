import { Module } from '@nestjs/common';
import { DispensasiService } from './dispensasi.service';
import { PenempatanUjianService } from './penempatan.service';
import { PeriodeUjianService } from './periode.service';
import { UjianController } from './ujian.controller';
import { UjianService } from './ujian.service';

/** Modul `ujian` (route `/ujian`, CLAUDE.md §7.2): kartu, dispensasi, periode, sesi, ruang, jadwal, penempatan, dan pengawas. */
@Module({ controllers: [UjianController], providers: [UjianService, DispensasiService, PeriodeUjianService, PenempatanUjianService] })
export class UjianModule {}
