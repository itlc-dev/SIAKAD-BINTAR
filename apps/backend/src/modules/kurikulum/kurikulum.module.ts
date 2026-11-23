import { Module } from '@nestjs/common';
import { MapelController, PengampuController } from './kurikulum.controller';
import { KurikulumService } from './kurikulum.service';
import { LingkupMateriController, TpController } from './lingkup-tp.controller';
import { LingkupTpService } from './lingkup-tp.service';
import { PenyiapanController } from './penyiapan.controller';
import { PenyiapanService } from './penyiapan.service';

@Module({
  controllers: [MapelController, PengampuController, PenyiapanController, LingkupMateriController, TpController],
  providers: [KurikulumService, PenyiapanService, LingkupTpService],
})
export class KurikulumModule {}
