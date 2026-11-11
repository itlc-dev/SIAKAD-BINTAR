import { Module } from '@nestjs/common';
import { AsetService } from './aset.service';
import { InventarisController } from './inventaris.controller';
import { KategoriAsetService } from './kategori.service';
import { PemeliharaanService } from './pemeliharaan.service';
import { RuanganController } from './ruangan.controller';
import { RuanganService } from './ruangan.service';

@Module({
  controllers: [RuanganController, InventarisController],
  providers: [RuanganService, KategoriAsetService, AsetService, PemeliharaanService],
})
export class InventarisModule {}
