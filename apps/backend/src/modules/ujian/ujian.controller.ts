import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import { DispensasiService } from './dispensasi.service';
import { PenempatanUjianService } from './penempatan.service';
import { PeriodeUjianService } from './periode.service';
import {
  BuatJadwalUjianDto, BuatPengawasUjianDto, BuatPeriodeUjianDto, BuatRuangUjianDto, BuatSesiUjianDto, CetakKartuMassalDto,
  DaftarJadwalUjianQueryDto, DaftarPenempatanQueryDto, DaftarPengawasQueryDto, DaftarPeriodeUjianQueryDto, DispensasiDto,
  GeneratePenempatanDto, JadwalUjianSayaQueryDto, KartuQueryDto, PeriodeWajibQueryDto, PindahPesertaDto, RiwayatDispensasiQueryDto,
  UbahJadwalUjianDto, UbahPeriodeUjianDto, UbahRuangUjianDto, UbahSesiUjianDto, UmumkanPenempatanDto,
} from './ujian.dto';
import { UjianService } from './ujian.service';

/** Route `/ujian`: kartu, dispensasi, periode ujian (ADM-37), serta sesi, ruang, jadwal, penempatan, dan pengawas (ADM-42/43; F4-07). */
@ApiTags('ujian')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('ujian')
@JenjangScope()
export class UjianController {
  constructor(
    private readonly svc: UjianService,
    private readonly dispensasi: DispensasiService,
    private readonly periode: PeriodeUjianService,
    private readonly penempatan: PenempatanUjianService,
  ) {}

  @ApiOperation({
    summary: 'GET /ujian/kartu/status',
    description: 'SQL: fn_evaluasi_kartu (SECURITY DEFINER), fn_tunggakan_spp. Status kartu selalu dievaluasi ulang. Periode bawaan aktif. SIS dirinya; ORT anak; staf id_siswa wajib.',
  })
  @Roles('KASIR', 'BENDAHARA', 'ADMIN_JENJANG', 'SISWA', 'ORANG_TUA') @Get('kartu/status')
  status(@Query() q: KartuQueryDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.status(q, user, aktor);
  }

  @ApiOperation({
    summary: 'GET /ujian/kartu/cetak',
    description: 'SQL: fn_evaluasi_kartu, peserta_ujian, ruang_ujian, ruangan, jadwal_ujian, sesi_ujian. Desain NONE = 403 (dicek lebih dulu); penempatan belum DIUMUMKAN = 409.',
  })
  @Roles('SISWA', 'ORANG_TUA', 'STAF_TU', 'ADMIN_JENJANG') @Get('kartu/cetak')
  cetak(@Query() q: KartuQueryDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.cetak(q, user, aktor);
  }

  @ApiOperation({
    summary: 'POST /ujian/kartu/cetak-massal',
    description: 'SQL: fn_evaluasi_kartu, fn_tunggakan_spp, peserta_ujian, jadwal_ujian. PRM-05: cetak kartu jamak (maks 100 siswa); siswa yang terblokir atau belum punya nomor peserta dilaporkan per siswa di gagal[].',
  })
  @Roles('STAF_TU', 'ADMIN_JENJANG') @Post('kartu/cetak-massal') @HttpCode(200)
  cetakMassal(@Body() dto: CetakKartuMassalDto, @Aktor() aktor: AktorDb) {
    return this.svc.cetakMassal(dto, aktor);
  }

  @ApiOperation({
    summary: 'POST /ujian/kartu/dispensasi',
    description: 'SQL: sp_override_kartu (definer), fn_evaluasi_kartu, riwayat_override_kasir. KSR-03. hari 1-7 (sampai akhir hari ke-N, dipotong akhir periode ujian); '
      + 'dicatat ke shift kasir yang sedang BUKA (tanpa shift 409). Hanya siswa menunggak (BLOCKED atau EXPIRED_OVERRIDE = perpanjangan); dispensasi aktif atau siswa lunas 409.',
  })
  @Roles('KASIR') @Post('kartu/dispensasi')
  beriDispensasi(@Body() dto: DispensasiDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.dispensasi.beri(dto, user, aktor);
  }

  @ApiOperation({
    summary: 'GET /ujian/kartu/riwayat-override',
    description: 'SQL: riwayat_override_kasir, hak_akses_kartu_ujian, siswa, staf. KSR-09. Jejak dispensasi satu periode (bawaan aktif), terbaru dulu, maks 200, plus jumlah per petugas.',
  })
  @Roles('BENDAHARA', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH') @Get('kartu/riwayat-override')
  riwayatDispensasi(@Query() q: RiwayatDispensasiQueryDto) {
    return this.dispensasi.riwayat(q);
  }

  @ApiOperation({
    summary: 'GET /ujian/periode',
    description: 'SQL: periode_ujian, semester, jadwal_ujian, hak_akses_kartu_ujian. ADM-37, ADM-38, ADM-42. Terbaru dulu; per baris: status penempatan, jumlah jadwal, jumlah siswa per status kartu.',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU') @Get('periode')
  daftarPeriode(@Query() q: DaftarPeriodeUjianQueryDto, @Aktor() aktor: AktorDb) {
    return this.periode.daftar(q, aktor);
  }

  @ApiOperation({
    summary: 'POST /ujian/periode',
    description: 'SQL: periode_ujian (CHECK tgl_selesai >= tgl_mulai). ADM-37. Periode baru TIDAK aktif; status kartu baru dihitung saat diaktifkan.',
  })
  @Roles('ADMIN_JENJANG') @Post('periode')
  buatPeriode(@Body() dto: BuatPeriodeUjianDto, @Aktor() aktor: AktorDb) {
    return this.periode.buat(dto, aktor);
  }

  @ApiOperation({
    summary: 'PATCH /ujian/periode/:id',
    description: 'SQL: periode_ujian (FOR UPDATE), jadwal_ujian, sp_generate_hak_akses (definer). ADM-37. is_active true, atau tgl_mulai pada periode aktif, mengevaluasi status kartu seluruh siswa aktif. '
      + 'Tanggal yang membuat jadwal ujian jatuh di luar rentang ditolak 422. Respons memuat siswa_diproses dan aktif_bersamaan (periode lain yang juga aktif).',
  })
  @Roles('ADMIN_JENJANG') @Patch('periode/:id')
  ubahPeriode(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UbahPeriodeUjianDto, @Aktor() aktor: AktorDb) {
    return this.periode.ubah(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'DELETE /ujian/periode/:id',
    description: 'SQL: sp_hapus_periode_ujian (definer). BUG-066. Hanya periode nonaktif tanpa sesi, ruang, jadwal, peserta, dan riwayat dispensasi; selain itu 409.',
  })
  @Roles('ADMIN_JENJANG') @Delete('periode/:id') @HttpCode(200)
  hapusPeriode(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.periode.hapus(id, aktor);
  }

  // ── F4-07: Sesi, Ruang, Jadwal, Penempatan, Daftar Hadir, Pengawas (BUG-065) ──

  @ApiOperation({ summary: 'GET /ujian/sesi', description: 'SQL: sesi_ujian (+ jumlah jadwal_ujian). Urut no_sesi.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Get('sesi')
  daftarSesi(@Query() q: PeriodeWajibQueryDto) {
    return this.penempatan.daftarSesi(q.id_periode_ujian);
  }

  @ApiOperation({ summary: 'POST /ujian/sesi', description: 'SQL: sesi_ujian (UNIQUE periode+no_sesi).' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('sesi')
  buatSesi(@Body() dto: BuatSesiUjianDto, @Aktor() aktor: AktorDb) {
    return this.penempatan.buatSesi(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /ujian/sesi/:id', description: 'SQL: sesi_ujian.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Patch('sesi/:id')
  ubahSesi(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UbahSesiUjianDto, @Aktor() aktor: AktorDb) {
    return this.penempatan.ubahSesi(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /ujian/sesi/:id', description: 'SQL: sesi_ujian (trg_hapus_sesi_ujian). Dipakai jadwal/pengawas = 409.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Delete('sesi/:id') @HttpCode(200)
  hapusSesi(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.penempatan.hapusSesi(id, aktor);
  }

  @ApiOperation({ summary: 'GET /ujian/ruang', description: 'SQL: ruang_ujian, ruangan (+ jumlah peserta_ujian). Urut urutan.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU') @Get('ruang')
  daftarRuang(@Query() q: PeriodeWajibQueryDto) {
    return this.penempatan.daftarRuang(q.id_periode_ujian);
  }

  @ApiOperation({ summary: 'POST /ujian/ruang', description: 'SQL: ruang_ujian (trg_ruang_ujian_valid: kapasitas_ujian <= ruangan.kapasitas).' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('ruang')
  buatRuang(@Body() dto: BuatRuangUjianDto, @Aktor() aktor: AktorDb) {
    return this.penempatan.buatRuang(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /ujian/ruang/:id', description: 'SQL: ruang_ujian.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Patch('ruang/:id')
  ubahRuang(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UbahRuangUjianDto, @Aktor() aktor: AktorDb) {
    return this.penempatan.ubahRuang(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /ujian/ruang/:id', description: 'SQL: ruang_ujian (trg_hapus_ruang_ujian). Berisi peserta/pengawas = 409.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Delete('ruang/:id') @HttpCode(200)
  hapusRuang(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.penempatan.hapusRuang(id, aktor);
  }

  @ApiOperation({ summary: 'GET /ujian/ruang/:id/daftar-hadir', description: 'SQL: ruang_ujian, peserta_ujian, siswa, rombel. Peserta ruang urut no_kursi.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU', 'GURU', 'WALI_KELAS') @Get('ruang/:id/daftar-hadir')
  daftarHadirRuang(@Param('id', ParseUUIDPipe) id: string) {
    return this.penempatan.daftarHadirRuang(id);
  }

  @ApiOperation({ summary: 'GET /ujian/jadwal/saya', description: 'SQL: jadwal_ujian, peserta_ujian (jika DIUMUMKAN), pengawas_ujian.' })
  @Roles('SISWA', 'ORANG_TUA', 'GURU', 'WALI_KELAS') @Get('jadwal/saya')
  jadwalSaya(@Query() q: JadwalUjianSayaQueryDto, @CurrentUser() user: AuthUser) {
    return this.penempatan.jadwalSaya(q, user);
  }

  @ApiOperation({ summary: 'GET /ujian/jadwal', description: 'SQL: jadwal_ujian, sesi_ujian, mata_pelajaran.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'KEPALA_SEKOLAH', 'STAF_TU', 'GURU', 'WALI_KELAS', 'GURU_BK', 'SISWA', 'ORANG_TUA')
  @Get('jadwal')
  daftarJadwal(@Query() q: DaftarJadwalUjianQueryDto) {
    return this.penempatan.daftarJadwal(q);
  }

  @ApiOperation({ summary: 'POST /ujian/jadwal', description: 'SQL: jadwal_ujian (trg_jadwal_ujian_valid, uq_jadwal_ujian_kohort). Bentrok = 409.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('jadwal')
  buatJadwal(@Body() dto: BuatJadwalUjianDto, @Aktor() aktor: AktorDb) {
    return this.penempatan.buatJadwal(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /ujian/jadwal/:id', description: 'SQL: jadwal_ujian.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Patch('jadwal/:id')
  ubahJadwal(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UbahJadwalUjianDto, @Aktor() aktor: AktorDb) {
    return this.penempatan.ubahJadwal(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /ujian/jadwal/:id', description: 'SQL: jadwal_ujian.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Delete('jadwal/:id') @HttpCode(200)
  hapusJadwal(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.penempatan.hapusJadwal(id, aktor);
  }

  @ApiOperation({ summary: 'POST /ujian/penempatan/generate', description: 'SQL: sp_generate_penempatan (SERIALIZABLE). Menimpa DRAFT; 423 jika sudah DIUMUMKAN; 422 jika kapasitas kurang.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('penempatan/generate') @HttpCode(200)
  generatePenempatan(@Body() dto: GeneratePenempatanDto, @Aktor() aktor: AktorDb) {
    return this.penempatan.generatePenempatan(dto, aktor);
  }

  @ApiOperation({ summary: 'GET /ujian/penempatan', description: 'SQL: peserta_ujian, siswa, ruang_ujian, rombel. Paginasi.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU') @Get('penempatan')
  daftarPenempatan(@Query() q: DaftarPenempatanQueryDto) {
    return this.penempatan.daftarPenempatan(q);
  }

  @ApiOperation({ summary: 'PUT /ujian/penempatan/pindah', description: 'SQL: sp_pindah_peserta. Pindah ruang/kursi atau beri nomor untuk siswa baru. Kursi terisi = 409.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Put('penempatan/pindah')
  pindahPeserta(@Body() dto: PindahPesertaDto, @Aktor() aktor: AktorDb) {
    return this.penempatan.pindahPeserta(dto, aktor);
  }

  @ApiOperation({ summary: 'POST /ujian/penempatan/umumkan', description: 'SQL: sp_umumkan_penempatan. DRAFT -> DIUMUMKAN. 422 bila ada siswa aktif belum ditempatkan.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('penempatan/umumkan') @HttpCode(200)
  umumkanPenempatan(@Body() dto: UmumkanPenempatanDto, @Aktor() aktor: AktorDb) {
    return this.penempatan.umumkanPenempatan(dto, aktor);
  }

  @ApiOperation({ summary: 'GET /ujian/pengawas', description: 'SQL: pengawas_ujian. GM hanya jadwal pengawasannya sendiri.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS') @Get('pengawas')
  daftarPengawas(@Query() q: DaftarPengawasQueryDto, @CurrentUser() user: AuthUser) {
    return this.penempatan.daftarPengawas(q, user);
  }

  @ApiOperation({ summary: 'POST /ujian/pengawas', description: 'SQL: pengawas_ujian (trg_pengawas_valid: guru dua ruang sesi sama = 409).' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('pengawas')
  buatPengawas(@Body() dto: BuatPengawasUjianDto, @Aktor() aktor: AktorDb) {
    return this.penempatan.buatPengawas(dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /ujian/pengawas/:id', description: 'SQL: pengawas_ujian.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Delete('pengawas/:id') @HttpCode(200)
  hapusPengawas(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.penempatan.hapusPengawas(id, aktor);
  }
}
