import { Module } from '@nestjs/common';
import { AkunSiswaService } from './akun-siswa.service';
import { OrangTuaService } from './orang-tua.service';
import { OrangTuaController, SiswaController } from './siswa.controller';
import { SiswaService } from './siswa.service';

@Module({
  controllers: [SiswaController, OrangTuaController],
  providers: [SiswaService, OrangTuaService, AkunSiswaService],
})
export class SiswaModule {}
