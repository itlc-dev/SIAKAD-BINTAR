import { Module } from '@nestjs/common';
import { BerkasService } from './berkas.service';
import { CaptchaService } from './captcha.service';
import { PendaftarService } from './pendaftar.service';
import { PeriodeService } from './periode.service';
import { PpdbController } from './ppdb.controller';
import { PpdbRateLimiter } from './ppdb-rate-limiter';

@Module({
  controllers: [PpdbController],
  providers: [BerkasService, CaptchaService, PendaftarService, PeriodeService, PpdbRateLimiter],
})
export class PpdbModule {}
