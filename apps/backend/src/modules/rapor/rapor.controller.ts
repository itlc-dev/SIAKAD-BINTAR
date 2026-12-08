import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  AjukanRaporDto, AksiRaporDto, AntreanRingkasanQueryDto, BukaPersetujuanRaporDto, CatatanQueryDto, DaftarRaporQueryDto, EksporRaporQueryDto, HitungRaporDto, HitungRombelDto, KembalikanRaporDto,
  LegerQueryDto, RaporPdfQueryDto, RaporSayaQueryDto, SegarkanAbsensiDto, SikapK13QueryDto, SimpanCatatanDto, SimpanSikapK13Dto, TranskripPdfQueryDto, UbahDeskripsiDto,
} from './rapor.dto';
import { RaporEksporService } from './rapor-ekspor.service';
import { RaporPdfService } from './rapor-pdf.service';
import { RaporService } from './rapor.service';

/**
 * Route jenjang modul rapor (F5-05, F5-06). Putaran 3: hitung. Putaran 4: daftar, deskripsi, catatan, ajukan, kembalikan, setujui,
 * portal siswa, dan unduh PDF. Rute statis (`catatan`, `saya`, `intrakurikuler`) dideklarasikan sebelum rute berparameter.
 */
@ApiTags('rapor')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('rapor')
@JenjangScope()
export class RaporController {
  constructor(private readonly svc: RaporService, private readonly pdf: RaporPdfService, private readonly ekspor: RaporEksporService) {}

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

  @ApiOperation({ summary: 'GET /rapor/intrakurikuler', description: 'SQL: v_rapor_intrakurikuler. Siswa x mapel satu rombel (SAS bawaan). Guru mapel hanya melihat mapel yang diampunya (FITUR-04 / AUD-07); Wali kelas rombelnya; KS dan AJ semua.' })
  @Roles('GURU', 'WALI_KELAS', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'ADMIN_JENJANG') @Get('intrakurikuler')
  daftar(@Query() q: DaftarRaporQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.daftar(q, user);
  }

  @ApiOperation({ summary: 'GET /rapor/antrean-ringkasan (UX-WF-A12)', description: 'SQL: rombel, penempatan_siswa, rapor_catatan. Ringkasan jumlah rapor DIAJUKAN/DISETUJUI/DRAFT lintas rombel untuk Kepala Sekolah.' })
  @Roles('KEPALA_SEKOLAH', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Get('antrean-ringkasan')
  antreanRingkasan(@Query() q: AntreanRingkasanQueryDto) {
    return this.svc.antreanRingkasan(q);
  }

  @ApiOperation({
    summary: 'PATCH /rapor/intrakurikuler/:id/deskripsi',
    description: 'SQL: rapor_intrakurikuler.deskripsi_capaian_custom & rapor_detail_k13.deskripsi_{pengetahuan,keterampilan}_custom (null = otomatis). Rapor terkunci atau periode ditutup = 423 (admin wajib alasan_override).',
  })
  @Roles('GURU', 'WALI_KELAS', 'ADMIN_JENJANG') @Patch('intrakurikuler/:id/deskripsi')
  ubahDeskripsi(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UbahDeskripsiDto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.ubahDeskripsi(id, dto, user, aktor);
  }

  @ApiOperation({
    summary: 'GET /rapor/sikap-k13',
    description: 'SQL: penempatan_siswa, siswa, rapor_sikap_k13, rapor_catatan. Nilai sikap spiritual dan sosial K13 per siswa satu rombel.',
  })
  @Roles('WALI_KELAS', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'ADMIN_JENJANG') @Get('sikap-k13')
  daftarSikapK13(@Query() q: SikapK13QueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.daftarSikapK13(q, user);
  }

  @ApiOperation({
    summary: 'PUT /rapor/sikap-k13',
    description: 'SQL: rapor_sikap_k13 (INSERT/UPDATE kolom isian, ck_sikap_k13_*). Hanya saat DRAFT (diajukan = 409, terkunci / periode SAS tutup = 423).',
  })
  @Roles('WALI_KELAS', 'ADMIN_JENJANG') @Put('sikap-k13')
  simpanSikapK13(@Body() dto: SimpanSikapK13Dto, @CurrentUser() user: AuthUser, @Aktor() aktor: AktorDb) {
    return this.svc.simpanSikapK13(dto, user, aktor);
  }

  @ApiOperation({
    summary: 'GET /rapor/leger',
    description: 'SQL: fn_leger_rombel, v_rapor_intrakurikuler. Leger nilai satu rombel beserta jumlah, rata-rata, peringkat, dan rincian P/K (khusus K13).',
  })
  @Roles('WALI_KELAS', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'ADMIN_JENJANG') @Get('leger')
  leger(@Query() q: LegerQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.leger(q, user);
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

  @ApiOperation({
    summary: 'GET /rapor/ekspor-zip/ringkasan',
    description: 'SQL: semester, rombel, kelas, penempatan_siswa, siswa, rapor_catatan, storage_objects. Pratinjau kesiapan ekspor rapor PDF ZIP per jenjang/rombel (F5-16 / USL-020 / ADM-53).',
  })
  @Roles('ADMIN_JENJANG') @Get('ekspor-zip/ringkasan')
  ringkasanEksporZip(@Query() q: EksporRaporQueryDto) {
    return this.ekspor.ringkasan(q);
  }

  @ApiOperation({
    summary: 'GET /rapor/ekspor-zip',
    description: 'SQL: semester, rombel, kelas, penempatan_siswa, siswa, rapor_catatan, storage_objects, audit_log. Mengalirkan ZIP rapor PDF final tanpa kompresi ulang + _MANIFEST.csv + _RINGKASAN.txt (F5-16 / USL-020). Maks 1 ekspor serentak (409).',
  })
  @Roles('ADMIN_JENJANG') @Get('ekspor-zip')
  eksporZip(@Query() q: EksporRaporQueryDto, @Aktor() aktor: AktorDb) {
    return this.ekspor.eksporZip(q, aktor);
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
