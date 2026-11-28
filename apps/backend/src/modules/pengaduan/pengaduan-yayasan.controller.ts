import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/guards/access';
import { SKEMA_BEARER } from '../../common/swagger';
import { ListPengaduanYayasanQueryDto } from './pengaduan.dto';
import { PengaduanService } from './pengaduan.service';

/**
 * Route yayasan [Y] (tanpa @JenjangScope(), tanpa header X-Jenjang): hanya SUPER_ADMIN.
 * Didaftarkan SEBELUM PengaduanController di PengaduanModule agar `GET /pengaduan/yayasan`
 * selalu cocok sebelum `GET /pengaduan/:id`.
 */
@ApiTags('pengaduan')
@ApiBearerAuth(SKEMA_BEARER)
@Controller('pengaduan')
export class PengaduanYayasanController {
  constructor(private readonly pengaduan: PengaduanService) {}

  @ApiOperation({
    summary: 'GET /pengaduan/yayasan (daftarYayasan)',
    description: 'SQL: schema_<jenjang>.pengaduan, pengaduan_respon, guru; schema_yayasan.users. Daftar pengaduan tujuan YAYASAN lintas 6 jenjang (YAY-06 / GAP-23).',
  })
  @Roles('SUPER_ADMIN')
  @Get('yayasan')
  daftarYayasan(@Query() q: ListPengaduanYayasanQueryDto) {
    return this.pengaduan.daftarYayasan(q);
  }
}
