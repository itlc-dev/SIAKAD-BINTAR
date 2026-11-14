import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import { DaftarTagihanQueryDto, TagihanSayaQueryDto } from './keuangan.dto';
import { KeuanganService } from './keuangan.service';

/** Route `/keuangan` (F4-05 MVP, sprint Putaran 5): baca tagihan. Generate tagihan dan diskon menyusul (bila sempat). */
@ApiTags('keuangan')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('keuangan')
@JenjangScope()
export class KeuanganController {
  constructor(private readonly svc: KeuanganService) {}

  @ApiOperation({
    summary: 'GET /keuangan/tagihan/saya',
    description: 'SQL: tagihan_spp, jenis_tagihan. Tagihan satu semester (bawaan aktif) + total tunggakan SPP jatuh tempo. SIS dirinya; ORT id_siswa anak wajib.',
  })
  @Roles('SISWA', 'ORANG_TUA') @Get('tagihan/saya')
  tagihanSaya(@Query() q: TagihanSayaQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.tagihanSaya(q, user);
  }

  @ApiOperation({ summary: 'GET /keuangan/tagihan', description: 'SQL: tagihan_spp, siswa, jenis_tagihan. Filter id_siswa, id_semester, status; urut jatuh tempo.' })
  @Roles('KASIR', 'BENDAHARA', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH') @Get('tagihan')
  daftarTagihan(@Query() q: DaftarTagihanQueryDto) {
    return this.svc.daftarTagihan(q);
  }
}
