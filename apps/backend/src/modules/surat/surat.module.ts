import { Module } from '@nestjs/common';
import { SuratController } from './surat.controller';
import { SuratService } from './surat.service';

/** Modul Surat Digital (F5-03 / N7 / R6). StorageModule, QueueModule, dan PrismaModule sudah @Global(). */
@Module({
  controllers: [SuratController],
  providers: [SuratService],
})
export class SuratModule {}
