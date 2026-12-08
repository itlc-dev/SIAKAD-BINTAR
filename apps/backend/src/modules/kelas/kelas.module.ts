import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ImportTahunAjaranService } from './import-tahun-ajaran.service';
import { KelasController, RombelController, SemesterController, TahunAjaranController } from './kelas.controller';
import { KelasService } from './kelas.service';
import { RombelService } from './rombel.service';
import { TahunAjaranService } from './tahun-ajaran.service';
import { TemplateKelasService } from './template-kelas.service';

@Module({
  imports: [AuthModule],
  controllers: [TahunAjaranController, SemesterController, KelasController, RombelController],
  providers: [TahunAjaranService, ImportTahunAjaranService, KelasService, TemplateKelasService, RombelService],
})
export class KelasModule {}
