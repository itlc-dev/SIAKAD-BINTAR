import { Module } from '@nestjs/common';
import { MapelController, PengampuController } from './kurikulum.controller';
import { KurikulumService } from './kurikulum.service';
import { PenyiapanController } from './penyiapan.controller';
import { PenyiapanService } from './penyiapan.service';

@Module({ controllers: [MapelController, PengampuController, PenyiapanController], providers: [KurikulumService, PenyiapanService] })
export class KurikulumModule {}
