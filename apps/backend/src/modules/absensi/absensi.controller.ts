import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  AbsensiHarianQueryDto, AbsensiMapelQueryDto, HitungRekapDto, RekapAbsensiQueryDto, RiwayatAbsensiQueryDto, RombelSayaQueryDto,
  SesiAbsensiMapelQueryDto, SimpanAbsensiDto, SimpanAbsensiMapelDto,
} from './absensi.dto';
import { AbsensiService } from './absensi.service';

/**
 * Route jenjang (F3-03; KEP-25 absensi dua buku). Buku harian per rombel: wali kelas atau akun sekretaris kelas rombel itu, dan AJ.
 * Buku mapel per jam pelajaran: guru pengampu jadwal itu, dan AJ. Kedua buku independen; konflik dibaca wali kelas.
 * GURU ikut di @Roles karena seed belum selalu memberi role WALI_KELAS; service tetap mewajibkan rombel.id_wali_kelas = guru user.
 */
@ApiTags('absensi')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('absensi')
@JenjangScope()
export class AbsensiController {
  constructor(private readonly svc: AbsensiService) {}

  @ApiOperation({
    summary: 'GET /absensi/rombel-saya',
    description: 'SQL: rombel, semester, guru. Rombel semester terpilih (bawaan aktif) yang buku hariannya boleh diisi user: diwalikan atau ditautkan sebagai akun sekretaris (KEP-25, BUG-054).',
  })
  @Roles('WALI_KELAS', 'GURU', 'SEKRETARIS_KELAS') @Get('rombel-saya')
  rombelSaya(@Query() q: RombelSayaQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.rombelSaya(user, q.id_semester);
  }

  @ApiOperation({
    summary: 'GET /absensi/harian',
    description: 'SQL: rombel, semester, penempatan_siswa, absensi_harian. Semua siswa AKTIF rombel; belum diisi = status null. Wali kelas atau sekretaris rombel itu, atau AJ.',
  })
  @Roles('ADMIN_JENJANG', 'WALI_KELAS', 'GURU', 'SEKRETARIS_KELAS') @Get('harian')
  harian(@Query() q: AbsensiHarianQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.harian(q, user);
  }

  @ApiOperation({
    summary: 'PUT /absensi/harian (bulk upsert)',
    description: 'SQL: absensi_harian (ON CONFLICT id_siswa+tanggal, id_user_pencatat = penyimpan terakhir), rekap_absensi_bulanan dihitung ulang. Wali kelas atau sekretaris rombel itu, atau AJ.',
  })
  @Roles('ADMIN_JENJANG', 'WALI_KELAS', 'GURU', 'SEKRETARIS_KELAS') @Put('harian')
  simpan(@Query() q: AbsensiHarianQueryDto, @Body() dto: SimpanAbsensiDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.simpan(q, dto, user, aktor);
  }

  @ApiOperation({
    summary: 'GET /absensi/mapel/sesi',
    description: 'SQL: jadwal_pelajaran, slot_jam, pengampu_mapel, mata_pelajaran, guru, rombel, semester, penempatan_siswa, absensi_mapel. Jam pelajaran pada hari tanggal itu (semester aktif): GM/WLK jadwalnya sendiri, AJ semua (KEP-25).',
  })
  @Roles('ADMIN_JENJANG', 'GURU', 'WALI_KELAS') @Get('mapel/sesi')
  sesiMapel(@Query() q: SesiAbsensiMapelQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.sesiMapel(q, user);
  }

  @ApiOperation({
    summary: 'GET /absensi/mapel',
    description: 'SQL: jadwal_pelajaran, semester, penempatan_siswa, siswa, absensi_mapel. Peserta jam itu (mapel agama: agama sesuai); belum diisi = status null. Guru pengampu jadwal itu, AJ; wali kelas rombel itu baca.',
  })
  @Roles('ADMIN_JENJANG', 'GURU', 'WALI_KELAS') @Get('mapel')
  mapel(@Query() q: AbsensiMapelQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.mapel(q, user);
  }

  @ApiOperation({
    summary: 'PUT /absensi/mapel (bulk upsert)',
    description: 'SQL: absensi_mapel (ON CONFLICT id_siswa+tanggal+id_slot_jam; trigger trg_absensi_mapel_valid). Tidak menyentuh absensi_harian, rekap, atau rapor. Guru pengampu jadwal itu, atau AJ.',
  })
  @Roles('ADMIN_JENJANG', 'GURU', 'WALI_KELAS') @Put('mapel')
  simpanMapel(@Query() q: AbsensiMapelQueryDto, @Body() dto: SimpanAbsensiMapelDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.simpanMapel(q, dto, user, aktor);
  }

  @ApiOperation({
    summary: 'GET /absensi/konflik',
    description: 'SQL: v_konflik_absensi (absensi_harian x absensi_mapel), siswa, penempatan_siswa. Status buku mapel yang berbeda dari buku harian, untuk ditinjau wali kelas rombel itu, atau AJ.',
  })
  @Roles('ADMIN_JENJANG', 'WALI_KELAS', 'GURU') @Get('konflik')
  konflik(@Query() q: AbsensiHarianQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.konflik(q, user);
  }

  @ApiOperation({ summary: 'GET /absensi/rekap', description: 'SQL: rekap_absensi_bulanan, siswa, rombel, siswa_ortu. Urut alpha terbanyak.' })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WALI_KELAS', 'GURU', 'GURU_BK', 'SISWA', 'ORANG_TUA') @Get('rekap')
  rekap(@Query() q: RekapAbsensiQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.rekap(q, user);
  }

  @ApiOperation({
    summary: 'GET /absensi/riwayat',
    description: 'SQL: absensi_harian, siswa, siswa_ortu. Riwayat presensi harian satu bulan (bawaan bulan ini WIB) milik siswa atau anak orang tua (ROLE-02).',
  })
  @Roles('SISWA', 'ORANG_TUA') @Get('riwayat')
  riwayat(@Query() q: RiwayatAbsensiQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.riwayat(q, user);
  }

  @ApiOperation({
    summary: 'POST /absensi/rekap/hitung (koreksi manual)',
    description: 'SQL: sp_hitung_rekap_absensi untuk semester aktif. Isi bulan dan tahun bersamaan; kosong = bulan ini (WIB). Job malam memakai fungsi yang sama.',
  })
  @Roles('ADMIN_JENJANG') @Post('rekap/hitung') @HttpCode(200)
  hitungRekap(@Body() dto: HitungRekapDto, @Aktor() aktor: AktorDb) {
    return this.svc.hitungUlangRekap(dto, aktor);
  }

  @ApiOperation({
    summary: 'POST /absensi/:id/bukti (multipart)',
    description: 'SQL: absensi_harian, storage_objects (schema_yayasan). Surat sakit/izin (PDF, JPEG, PNG, maks 10 MB) untuk catatan SAKIT atau IZIN. :id = absensi_harian.id dari GET /absensi/harian. Penyimpanan: disk VPS 2 (BERKAS_DIR); 503 bila belum dikonfigurasi.',
  })
  @ApiConsumes('multipart/form-data')
  @Roles('ADMIN_JENJANG', 'WALI_KELAS', 'GURU') @Post(':id/bukti')
  unggahBukti(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.unggahBukti(req, id, user, aktor);
  }

  @ApiOperation({ summary: 'GET /absensi/:id/bukti (unduh)', description: 'SQL: absensi_harian, storage_objects (schema_yayasan), siswa_ortu. Berkas dialirkan apa adanya (bukan envelope JSON). Hak: staf, siswa miliknya, orang tua anaknya.' })
  @Roles('ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WALI_KELAS', 'GURU', 'GURU_BK', 'SISWA', 'ORANG_TUA') @Get(':id/bukti')
  bukaBukti(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.svc.bukaBukti(id, user);
  }
}
