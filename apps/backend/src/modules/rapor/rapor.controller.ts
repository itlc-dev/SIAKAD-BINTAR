import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  AjukanRaporDto, AksiRaporDto, BukaPersetujuanRaporDto, CatatanQueryDto, DaftarRaporQueryDto, EksporRaporZipQueryDto, HitungRaporDto,
  HitungRombelDto, KembalikanRaporDto, RaporPdfQueryDto, RaporSayaQueryDto, SegarkanAbsensiDto, SimpanCatatanDto, TranskripPdfQueryDto,
  UbahDeskripsiDto,
} from './rapor.dto';
import { RaporEksporService } from './rapor-ekspor.service';
import { RaporPdfService } from './rapor-pdf.service';
import { RaporService } from './rapor.service';

/**
 * Route jenjang modul rapor (F5-05, F5-06, ADM-53). Putaran 3: hitung. Putaran 4: daftar, deskripsi, catatan, ajukan, kembalikan, setujui,
 * portal siswa, unduh PDF, dan ekspor rapor ZIP. Rute statis (`catatan`, `saya`, `ekspor-zip`, `intrakurikuler`) dideklarasikan sebelum rute berparameter.
 */
@ApiTags('rapor')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('rapor')
@JenjangScope()
export class RaporController {
  constructor(
    private readonly svc: RaporService,
    private readonly pdf: RaporPdfService,
    private readonly ekspor: RaporEksporService,
  ) {}

  @ApiOperation({
    summary: 'POST /rapor/intrakurikuler/hitung',
    description: 'SQL: sp_hitung_rapor_rombel (SECURITY DEFINER, advisory lock per pengampu: sibuk = 409). Hasil {dihitung, belum_lengkap, terkunci, dilewati_agama}. Bobot/template belum diatur = 422. Periode STS/SAS ditutup = 423 (admin wajib alasan_override).',
  })
  @Roles('ADMIN_JENJANG', 'GURU', 'WALI_KELAS') @Post('intrakurikuler/hitung') @HttpCode(200)
  hitung(@Body() dto: HitungRaporDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.hitung(dto, user, aktor);
  }

  @ApiOperation({
    summary: 'POST /rapor/intrakurikuler/hitung-rombel',
    description: 'SQL: sp_hitung_rapor_rombel per mapel. Hitung semua mapel aktif satu rombel (ADM-20 "Hitung semua"): wali kelas rombel itu atau admin. Satu transaksi per mapel; yang gagal dicatat di gagal[] (periode tutup = 423, admin wajib alasan_override).',
  })
  @Roles('WALI_KELAS', 'ADMIN_JENJANG') @Post('intrakurikuler/hitung-rombel') @HttpCode(200)
  hitungRombel(@Body() dto: HitungRombelDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.hitungRombel(dto, user, aktor);
  }

  @ApiOperation({ summary: 'GET /rapor/intrakurikuler', description: 'SQL: v_rapor_intrakurikuler. Siswa x mapel satu rombel (SAS bawaan). Wali kelas hanya rombelnya; KS dan AJ semua.' })
  @Roles('WALI_KELAS', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'ADMIN_JENJANG') @Get('intrakurikuler')
  daftar(@Query() q: DaftarRaporQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.daftar(q, user);
  }

  @ApiOperation({ summary: 'PATCH /rapor/intrakurikuler/:id/deskripsi', description: 'SQL: rapor_intrakurikuler.deskripsi_capaian_custom (null = otomatis). Rapor terkunci atau periode ditutup = 423 (admin wajib alasan_override).' })
  @Roles('WALI_KELAS', 'ADMIN_JENJANG') @Patch('intrakurikuler/:id/deskripsi')
  ubahDeskripsi(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UbahDeskripsiDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.ubahDeskripsi(id, dto, user, aktor);
  }

  @ApiOperation({ summary: 'GET /rapor/catatan', description: 'SQL: rapor_catatan, fn_kelengkapan_rapor, storage_objects. Satu baris per siswa rombel: catatan, kehadiran, keputusan, status, kelengkapan nilai, status PDF.' })
  @Roles('WALI_KELAS', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'ADMIN_JENJANG') @Get('catatan')
  catatan(@Query() q: CatatanQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.catatan(q, user);
  }

  @ApiOperation({ summary: 'PUT /rapor/catatan', description: 'SQL: rapor_catatan (INSERT berkolom minimal + UPDATE kolom isian). Isian wali kelas. Hanya saat DRAFT (diajukan = 409). Rapor terkunci atau periode SAS ditutup = 423 (admin wajib alasan_override).' })
  @Roles('WALI_KELAS', 'ADMIN_JENJANG') @Put('catatan')
  simpanCatatan(@Body() dto: SimpanCatatanDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.simpanCatatan(dto, user, aktor);
  }

  @ApiOperation({ summary: 'POST /rapor/catatan/segarkan-absensi', description: 'SQL: rapor_catatan, rekap_absensi_bulanan. BUG-057: menyegarkan kehadiran rapor DRAFT satu rombel dari rekap absensi terbaru (periode SAS ditutup = 423; admin wajib alasan_override).' })
  @Roles('WALI_KELAS', 'ADMIN_JENJANG') @Post('catatan/segarkan-absensi') @HttpCode(200)
  segarkanAbsensi(@Body() dto: SegarkanAbsensiDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.segarkanAbsensi(dto, user, aktor);
  }

  @ApiOperation({ summary: 'POST /rapor/ajukan', description: 'SQL: sp_ajukan_rapor per siswa (satu transaksi per siswa). Nilai belum lengkap = 422 pada siswa itu; semester genap wajib keputusan; periode SAS ditutup = 423 (admin wajib alasan_override).' })
  @Roles('WALI_KELAS', 'ADMIN_JENJANG') @Post('ajukan') @HttpCode(200)
  ajukan(@Body() dto: AjukanRaporDto, @Aktor() aktor: AktorDb) {
    return this.svc.ajukan(dto, aktor);
  }

  @ApiOperation({ summary: 'POST /rapor/kembalikan', description: 'SQL: sp_kembalikan_rapor, audit_log. DIAJUKAN kembali DRAFT. Catatan wajib (disimpan di audit_log).' })
  @Roles('KEPALA_SEKOLAH') @Post('kembalikan') @HttpCode(200)
  kembalikan(@Body() dto: KembalikanRaporDto, @Aktor() aktor: AktorDb) {
    return this.svc.kembalikan(dto, aktor);
  }

  @ApiOperation({
    summary: 'POST /rapor/setujui',
    description: 'SQL: sp_setujui_rapor per siswa: rapor terkunci dan PDF ber-QR dirender di belakang (antrean pdf-render). Siswa tetap AKTIF sampai Admin menaikkan semester (K-14 Opsi 1, BUG-053). Koreksi sebelum naik semester lewat POST /rapor/buka-persetujuan.',
  })
  @Roles('KEPALA_SEKOLAH') @Post('setujui') @HttpCode(200)
  setujui(@Body() dto: AksiRaporDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.pdf.setujui(dto, user, aktor);
  }

  @ApiOperation({
    summary: 'POST /rapor/buka-persetujuan',
    description: 'SQL: sp_buka_persetujuan_rapor, audit_log. DISETUJUI kembali DRAFT untuk koreksi sebelum naik semester (423 bila semester sudah lampau): PDF lama dilepas. Alasan wajib.',
  })
  @Roles('ADMIN_JENJANG') @Post('buka-persetujuan') @HttpCode(200)
  bukaPersetujuan(@Body() dto: BukaPersetujuanRaporDto, @Aktor() aktor: AktorDb) {
    return this.svc.bukaPersetujuan(dto, aktor);
  }

  @ApiOperation({ summary: 'GET /rapor/saya', description: 'SQL: semester, rapor_catatan, storage_objects. Semester siswa beserta status rapor dan kesiapan PDF. ORANG_TUA wajib mengirim id_siswa anak.' })
  @Roles('SISWA', 'ORANG_TUA') @Get('saya')
  saya(@Query() q: RaporSayaQueryDto, @CurrentUser() user: AuthUser) {
    return this.pdf.saya(q, user);
  }

  /** Sebelum `:id_siswa/pdf` supaya tidak tertangkap ParseUUIDPipe. */
  @ApiOperation({
    summary: 'GET /rapor/transkrip-saya',
    description: 'SQL: penempatan_siswa, semester, rapor_catatan, v_rapor_intrakurikuler. Transkrip nilai per mata pelajaran portal siswa (SO-02); nilai hanya tampil untuk semester berstatus DISETUJUI.',
  })
  @Roles('SISWA', 'ORANG_TUA') @Get('transkrip-saya')
  transkripSaya(@Query() q: RaporSayaQueryDto, @CurrentUser() user: AuthUser) {
    return this.pdf.transkripSaya(q, user);
  }

  @ApiOperation({
    summary: 'GET /rapor/transkrip-saya/pdf',
    description: 'SQL: penempatan_siswa, semester, rapor_catatan, v_rapor_intrakurikuler. Mengunduh PDF Transkrip Nilai Akademik (desain non-rapor resmi) untuk semester yang sudah disetujui Kepala Sekolah.',
  })
  @Roles('SISWA', 'ORANG_TUA') @Get('transkrip-saya/pdf')
  unduhTranskripPdf(@Query() q: TranskripPdfQueryDto, @CurrentUser() user: AuthUser) {
    return this.pdf.unduhPdfTranskrip(q, user);
  }

  /** Sebelum `:id_siswa/pdf` supaya `ekspor-zip` tidak tertangkap ParseUUIDPipe. */
  @ApiOperation({
    summary: 'GET /rapor/ekspor-zip/pratinjau',
    description: 'SQL: semester, rombel, penempatan_siswa, siswa, rapor_catatan, rapor_intrakurikuler, storage_objects. ADM-53. Ringkasan jumlah siswa dan PDF rapor siap unduh per rombel.',
  })
  @Roles('ADMIN_JENJANG') @Get('ekspor-zip/pratinjau')
  pratinjauEksporZip(@Query() q: EksporRaporZipQueryDto) {
    return this.ekspor.pratinjau(q);
  }

  @ApiOperation({
    summary: 'GET /rapor/ekspor-zip',
    description: 'SQL: semester, rombel, penempatan_siswa, siswa, rapor_catatan, rapor_intrakurikuler, storage_objects. ADM-53. Mengalirkan arsip ZIP (Method 0 STORE, streaming O(1) RAM) berisi PDF rapor siap unduh + manifest.txt. 422 bila belum ada PDF siap.',
  })
  @Roles('ADMIN_JENJANG') @Get('ekspor-zip')
  eksporZip(@Query() q: EksporRaporZipQueryDto, @CurrentUser() user: AuthUser) {
    return this.ekspor.eksporZip(q, user);
  }

  @ApiOperation({
    summary: 'GET /rapor/:id_siswa/pdf',
    description: 'SQL: rapor_catatan, storage_objects. PDF rapor resmi dialirkan dari disk setelah cek hak (USL-018). Role SISWA diblokir (diarahkan ke Transkrip Nilai). Hanya bila ATTACHED: diproses = 409, belum disetujui = 404.',
  })
  @Roles('SISWA', 'ORANG_TUA', 'WALI_KELAS', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'ADMIN_JENJANG') @Get(':id_siswa/pdf')
  unduhPdf(@Param('id_siswa', ParseUUIDPipe) idSiswa: string, @Query() q: RaporPdfQueryDto, @CurrentUser() user: AuthUser) {
    return this.pdf.bukaPdf(idSiswa, q, user);
  }
}
