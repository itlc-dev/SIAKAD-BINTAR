import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AkunPegawaiService } from './akun-pegawai.service';
import { GuruController } from './guru.controller';
import { GuruService } from './guru.service';
import { PegawaiController } from './pegawai.controller';
import { PegawaiService } from './pegawai.service';
import { StafController } from './staf.controller';
import { StafService } from './staf.service';

/** /guru, /staf (route jenjang) dan /pegawai (route yayasan). AuthModule (L1) menyediakan PasswordService. */
@Module({
  imports: [AuthModule],
  controllers: [GuruController, StafController, PegawaiController],
  providers: [AkunPegawaiService, GuruService, StafService, PegawaiService],
})
export class GuruModule {}
