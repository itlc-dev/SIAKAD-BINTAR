import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../../common/guards/access';
import { ListPegawaiQueryDto } from './guru.dto';
import { PegawaiService } from './pegawai.service';

/** Route yayasan (tanpa @JenjangScope(), tanpa X-Jenjang): lintas jenjang hanya untuk SUPER_ADMIN. */
@Controller('pegawai')
export class PegawaiController {
  constructor(private readonly pegawai: PegawaiService) {}

  @Roles('SUPER_ADMIN') @Get('lintas-jenjang')
  lintasJenjang(@Query() q: ListPegawaiQueryDto) {
    return this.pegawai.lintasJenjang(q);
  }
}
