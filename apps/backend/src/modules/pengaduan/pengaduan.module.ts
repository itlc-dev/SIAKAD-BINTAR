import { Module } from '@nestjs/common';
import { PengaduanYayasanController } from './pengaduan-yayasan.controller';
import { PengaduanController } from './pengaduan.controller';
import { PengaduanService } from './pengaduan.service';

/**
 * Modul Pengaduan (F4-03 / N8 / R12).
 * URUTAN controllers penting: PengaduanYayasanController (`GET /pengaduan/yayasan` tanpa X-Jenjang)
 * wajib didaftarkan sebelum PengaduanController (`GET /pengaduan/:id` ber-X-Jenjang).
 */
@Module({
  controllers: [PengaduanYayasanController, PengaduanController],
  providers: [PengaduanService],
})
export class PengaduanModule {}
