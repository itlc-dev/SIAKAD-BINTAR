import { Module } from '@nestjs/common';
import { MapelController, PengampuController } from './kurikulum.controller';
import { KurikulumService } from './kurikulum.service';

@Module({ controllers: [MapelController, PengampuController], providers: [KurikulumService] })
export class KurikulumModule {}
