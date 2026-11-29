import { Module } from '@nestjs/common';
import { PerpustakaanController } from './perpustakaan.controller';
import { PerpustakaanService } from './perpustakaan.service';

/** Modul Perpustakaan Yayasan terpusat di `schema_yayasan` (S2 / F3-04). */
@Module({
  controllers: [PerpustakaanController],
  providers: [PerpustakaanService],
})
export class PerpustakaanModule {}
