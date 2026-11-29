import { Module } from '@nestjs/common';
import { PengumumanController } from './pengumuman.controller';
import { PengumumanService } from './pengumuman.service';

/** Modul Papan Pengumuman Sederhana (F5-21 / R13 / N10). */
@Module({
  controllers: [PengumumanController],
  providers: [PengumumanService],
})
export class PengumumanModule {}
