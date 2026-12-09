import { Global, Module } from '@nestjs/common';
import { PublikasiController } from './publikasi.controller';
import { PublikasiService } from './publikasi.service';

@Global()
@Module({
  controllers: [PublikasiController],
  providers: [PublikasiService],
  exports: [PublikasiService],
})
export class PublikasiModule {}
