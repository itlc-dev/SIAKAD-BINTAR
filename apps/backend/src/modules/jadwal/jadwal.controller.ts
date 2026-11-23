import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { CurrentUser, JenjangScope, Roles, type AuthUser } from '../../common/guards/access';
import { SKEMA_BEARER, SKEMA_JENJANG } from '../../common/swagger';
import type { Aktor as AktorDb } from '../../prisma/tenant-prisma.service';
import {
  CreateJadwalPelajaranDto, CreateSlotJamDto, JadwalSayaQueryDto, ListJadwalPelajaranQueryDto, ListSlotJamQueryDto, SalinJadwalDto, SalinSlotJamDto,
  SimpanSusunanHariDto, TukarJadwalDto, UpdateJadwalPelajaranDto, UpdateSlotJamDto,
} from './jadwal.dto';
import { JadwalService } from './jadwal.service';

/** Route jenjang (F4-08 MVP). Menyusun: ADMIN_JENJANG, WAKIL_KEPALA_SEKOLAH. SUPER_ADMIN lolos semua. */
@ApiTags('jadwal')
@ApiBearerAuth(SKEMA_BEARER)
@ApiSecurity(SKEMA_JENJANG)
@Controller('jadwal')
@JenjangScope()
export class JadwalController {
  constructor(private readonly svc: JadwalService) {}

  // ─── Slot jam ─────────────────────────────────────────────────────────────────────────────────

  @ApiOperation({ summary: 'GET /jadwal/slot-jam (list)', description: 'SQL: slot_jam (+ jumlah jadwal_pelajaran). Urut hari, jam_ke.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'KEPALA_SEKOLAH', 'STAF_TU', 'GURU', 'WALI_KELAS', 'GURU_BK', 'SISWA', 'ORANG_TUA')
  @Get('slot-jam')
  listSlot(@Query() q: ListSlotJamQueryDto) {
    return this.svc.listSlot(q);
  }

  @ApiOperation({
    summary: 'PUT /jadwal/slot-jam/susunan (simpan susunan satu hari)',
    description: 'SQL: sp_simpan_susunan_hari. BUG-097. Menyimpan seluruh jam bel satu hari secara atomik (geser, sisip, perpanjang istirahat). Slot ber-id dipertahankan; yang tidak disebut dibuang (409 bila terpakai).',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Put('slot-jam/susunan')
  simpanSusunan(@Body() dto: SimpanSusunanHariDto, @Aktor() aktor: AktorDb) {
    return this.svc.simpanSusunanHari(dto, aktor);
  }

  @ApiOperation({
    summary: 'POST /jadwal/slot-jam/salin-semester (salin jam bel semester)',
    description: 'SQL: sp_salin_slot_semester. BUG-098. Hanya menambah slot yang belum ada di semester tujuan.',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('slot-jam/salin-semester') @HttpCode(200)
  salinSlot(@Body() dto: SalinSlotJamDto, @Aktor() aktor: AktorDb) {
    return this.svc.salinSlot(dto, aktor);
  }

  @ApiOperation({ summary: 'POST /jadwal/slot-jam (buat)', description: 'SQL: slot_jam (UNIQUE hari+jam_ke, trg_slot_tumpang_tindih BT409).' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('slot-jam')
  buatSlot(@Body() dto: CreateSlotJamDto, @Aktor() aktor: AktorDb) {
    return this.svc.buatSlot(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /jadwal/slot-jam/:id (ubah)', description: 'SQL: slot_jam. Hari tidak bisa dipindah.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Patch('slot-jam/:id')
  ubahSlot(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSlotJamDto, @Aktor() aktor: AktorDb) {
    return this.svc.ubahSlot(id, dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /jadwal/slot-jam/:id (hapus)', description: 'SQL: slot_jam (trg_hapus_slot_jam). Slot terpakai = 409.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Delete('slot-jam/:id') @HttpCode(200)
  hapusSlot(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.svc.hapusSlot(id, aktor);
  }

  // ─── Jadwal pelajaran ─────────────────────────────────────────────────────────────────────────

  @ApiOperation({
    summary: 'GET /jadwal/pelajaran (list)',
    description: 'SQL: jadwal_pelajaran + slot_jam, mata_pelajaran, guru, rombel, ruangan. Tepat satu filter id_rombel/id_guru/id_ruangan. '
      + 'STAF_TU membaca semua; WALI_KELAS hanya id_rombel rombel yang diwalikannya (BUG-081).',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH', 'KEPALA_SEKOLAH', 'STAF_TU', 'WALI_KELAS') @Get('pelajaran')
  listPelajaran(@Query() q: ListJadwalPelajaranQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.listPelajaran(q, user);
  }

  @ApiOperation({ summary: 'POST /jadwal/pelajaran (buat)', description: 'SQL: sp_simpan_jadwal. Bentrok guru/rombel/ruang = 409, ruang tidak muat = 422.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('pelajaran')
  buatPelajaran(@Body() dto: CreateJadwalPelajaranDto, @Aktor() aktor: AktorDb) {
    return this.svc.buatPelajaran(dto, aktor);
  }

  @ApiOperation({ summary: 'PATCH /jadwal/pelajaran/:id (pindah)', description: 'SQL: sp_simpan_jadwal. Pengampu tetap; id_ruangan kosong = ruang tetap.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Patch('pelajaran/:id')
  ubahPelajaran(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateJadwalPelajaranDto, @Aktor() aktor: AktorDb) {
    return this.svc.ubahPelajaran(id, dto, aktor);
  }

  @ApiOperation({
    summary: 'POST /jadwal/pelajaran/tukar',
    description: 'SQL: sp_tukar_jadwal. BUG-096. Menukar jam dua jadwal dalam satu transaksi; bentrok guru, rombel, atau ruang pada jam baru = 409.',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('pelajaran/tukar') @HttpCode(200)
  tukar(@Body() dto: TukarJadwalDto, @Aktor() aktor: AktorDb) {
    return this.svc.tukarJadwal(dto, aktor);
  }

  @ApiOperation({ summary: 'DELETE /jadwal/pelajaran/:id (hapus)', description: 'SQL: jadwal_pelajaran.' })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Delete('pelajaran/:id') @HttpCode(200)
  hapusPelajaran(@Param('id', ParseUUIDPipe) id: string, @Aktor() aktor: AktorDb) {
    return this.svc.hapusPelajaran(id, aktor);
  }

  @ApiOperation({
    summary: 'POST /jadwal/salin (salin jadwal semester)',
    description: 'SQL: sp_salin_jadwal_semester. BUG-082. Rombel dipadankan menurut (kelas, nama rombel); pengampu menurut (guru, mapel). Idempoten: yang bentrok dilewati.',
  })
  @Roles('ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH') @Post('salin') @HttpCode(200)
  salin(@Body() dto: SalinJadwalDto, @Aktor() aktor: AktorDb) {
    return this.svc.salinJadwal(dto, aktor);
  }

  // ─── Jadwal saya ──────────────────────────────────────────────────────────────────────────────

  @ApiOperation({
    summary: 'GET /jadwal/saya',
    description: 'SQL: guru/siswa/siswa_ortu, penempatan_siswa, slot_jam, jadwal_pelajaran. GM/WLK: jadwal mengajar. SIS: rombelnya. ORT: id_siswa anak wajib.',
  })
  @Roles('GURU', 'WALI_KELAS', 'SISWA', 'ORANG_TUA') @Get('saya')
  saya(@Query() q: JadwalSayaQueryDto, @CurrentUser() user: AuthUser) {
    return this.svc.saya(q, user);
  }
}
