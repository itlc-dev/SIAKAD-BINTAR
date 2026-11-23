import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import {
  CreateJenisTagihanDto, DaftarJenisTagihanQueryDto, DaftarTagihanQueryDto, GenerateTagihanDto, TagihanSayaQueryDto, UpdateJenisTagihanDto,
} from './keuangan.dto';
import { KeuanganService } from './keuangan.service';
import { TagihanMassalService } from './tagihan-massal.service';

/** Route `/keuangan`: baca tagihan (F4-05 MVP), jenis tagihan dan generate tagihan massal (F4-02, KSR-04, KSR-05). Diskon menyusul. */
@ApiTags('keuangan')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('keuangan')
@JenjangScope()
export class KeuanganController {
  constructor(private readonly svc: KeuanganService, private readonly massal: TagihanMassalService) {}

  @ApiOperation({
    summary: 'GET /keuangan/tagihan/saya',
    description: 'SQL: tagihan_spp, jenis_tagihan. Tagihan satu semester (bawaan aktif) + total tunggakan SPP jatuh tempo. SIS dirinya; ORT id_siswa anak wajib.',
  })
  @Roles('SISWA', 'ORANG_TUA') @Get('tagihan/saya')
  tagihanSaya(@Query() q: TagihanSayaQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.tagihanSaya(q, user);
  }

  @ApiOperation({ summary: 'GET /keuangan/tagihan', description: 'SQL: tagihan_spp, siswa, jenis_tagihan. Filter id_siswa, id_semester, status; urut jatuh tempo. K-04 (PRM-03): STAF_TU boleh melihat (baca saja).' })
  @Roles('KASIR', 'BENDAHARA', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'STAF_TU') @Get('tagihan')
  daftarTagihan(@Query() q: DaftarTagihanQueryDto) {
    return this.svc.daftarTagihan(q);
  }

  @ApiOperation({ summary: 'GET /keuangan/jenis-tagihan', description: 'SQL: jenis_tagihan. KSR-04. Filter aktif, cari kode atau nama; urut aktif lalu kode. K-04 (PRM-03): STAF_TU boleh melihat (baca saja).' })
  @Roles('BENDAHARA', 'ADMIN_JENJANG', 'KASIR', 'KEPALA_SEKOLAH', 'STAF_TU') @Get('jenis-tagihan')
  daftarJenis(@Query() q: DaftarJenisTagihanQueryDto) {
    return this.massal.daftarJenis(q);
  }

  @ApiOperation({ summary: 'POST /keuangan/jenis-tagihan', description: 'SQL: jenis_tagihan. KSR-04. Kode unik (409), nominal > 0, frekuensi wajib bila berulang (422).' })
  @Roles('BENDAHARA', 'ADMIN_JENJANG') @Post('jenis-tagihan')
  buatJenis(@Body() dto: CreateJenisTagihanDto, @Aktor() aktor: AktorDb) {
    return this.massal.buatJenis(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /keuangan/jenis-tagihan/:id', description: 'SQL: jenis_tagihan. KSR-04. Tanpa hapus: nonaktifkan lewat is_active. Tagihan lama tidak berubah.' })
  @Roles('BENDAHARA', 'ADMIN_JENJANG') @Patch('jenis-tagihan/:id')
  ubahJenis(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateJenisTagihanDto, @Aktor() aktor: AktorDb) {
    return this.massal.ubahJenis(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'GET /keuangan/tagihan/generate/pratinjau',
    description: 'SQL: siswa, penempatan_siswa, rombel, tagihan_spp, periode_ujian. KSR-05. Jumlah sasaran, yang sudah punya tagihan sama, dan periode ujian terdampak. Tanpa menulis.',
  })
  @Roles('BENDAHARA', 'ADMIN_JENJANG') @Get('tagihan/generate/pratinjau')
  pratinjauGenerate(@Query() q: GenerateTagihanDto) {
    return this.massal.pratinjau(q);
  }

  @ApiOperation({
    summary: 'POST /keuangan/tagihan/generate',
    description: 'SQL: sp_generate_tagihan (definer, idempoten lewat ux_tagihan_periode), trigger evaluasi kartu ujian. F4-02, KSR-05. Hasil {dibuat, dilewati, periode_ujian_terdampak}.',
  })
  @Roles('BENDAHARA', 'ADMIN_JENJANG') @Post('tagihan/generate')
  generate(@Body() dto: GenerateTagihanDto, @Aktor() aktor: AktorDb) {
    return this.massal.generate(dto, aktor);
  }
}
