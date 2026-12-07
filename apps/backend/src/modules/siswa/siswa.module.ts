import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AkunSiswaService } from './akun-siswa.service';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { MutasiService } from './mutasi.service';
import { OrangTuaService } from './orang-tua.service';
import { OrangTuaController, SiswaController } from './siswa.controller';
import { SiswaService } from './siswa.service';

@Module({
  imports: [AuthModule],
  controllers: [SiswaController, OrangTuaController, DashboardController],
  providers: [SiswaService, OrangTuaService, AkunSiswaService, DashboardService, MutasiService],
})
export class SiswaModule {}
