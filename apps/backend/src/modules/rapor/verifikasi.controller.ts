import { BadRequestException, Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Jenjang } from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { Public } from '../../common/guards/access';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { uraiToken, verifyTtd } from './ttd.util';

/** Hasil verifikasi untuk pemindai QR. Sengaja TANPA nilai siswa (API_AND_DB_LOGIC.md §4.3). */
export interface HasilVerifikasi {
  valid: true;
  jenis_dokumen: 'Rapor';
  jenjang: string;
  nama_siswa: string;
  nomor_induk: string;
  semester: string;
  tahun_ajaran: string;
  ditandatangani_pada: string | null;
  /** SHA-256 berkas resmi; null selama PDF belum dilampirkan. Dipakai untuk membandingkan salinan cetak atau berkas yang dibagikan. */
  sha256_hash: string | null;
}

interface BarisStorage { jenjang_unit: string | null; modul_asal: string | null; id_record_asal: string | null; sha256_hash: string | null }
interface BarisRapor { nama_lengkap: string; nis: string; semester: string; tahun_ajaran: string; ditandatangani: Date | null }

/**
 * GET /verifikasi/:token (F5-07, publik tanpa login). Token = `{id_storage}.{HMAC}` dari QR di PDF rapor. HMAC menandatangani identitas
 * record (`{jenjang}|RAPOR|{id_rapor_catatan}|{id_storage}`), jadi hanya backend yang bisa menerbitkannya. Token palsu, id tak dikenal,
 * dan identitas yang tidak cocok semuanya dijawab 404 yang sama supaya pemindai tidak bisa menebak id.
 */
@ApiTags('verifikasi')
@Controller('verifikasi')
export class VerifikasiController {
  constructor(private readonly manager: PrismaManager) {}

  @ApiOperation({ summary: 'GET /verifikasi/:token', description: 'SQL: storage_objects (schema_yayasan), rapor_catatan. Publik. Memeriksa keaslian rapor dari QR. Tanpa nilai siswa.' })
  @Public() @Get(':token')
  async periksa(@Param('token') token: string) {
    const t = uraiToken(token);
    if (!t) throw new BadRequestException('Format token tidak sah');
    const [s] = await this.manager.yayasan.$queryRaw<BarisStorage[]>`
      SELECT jenjang_unit, modul_asal, id_record_asal, sha256_hash FROM storage_objects
      WHERE id = ${t.idStorage}::uuid AND is_immutable_signed_pdf`;
    if (!s?.jenjang_unit || s.modul_asal !== 'RAPOR' || !s.id_record_asal || !verifyTtd(t.hmac, s.jenjang_unit, 'RAPOR', s.id_record_asal, t.idStorage)) {
      throw new NotFoundException('Dokumen tidak ditemukan atau tanda tangan tidak sah');
    }
    const [r] = await this.manager.jenjang(s.jenjang_unit as Jenjang).$queryRaw<BarisRapor[]>`
      SELECT si.nama_lengkap, si.nis, sm.nama AS semester, ta.nama AS tahun_ajaran,
             (SELECT max(ri.locked_at) FROM rapor_intrakurikuler ri WHERE ri.id_siswa = c.id_siswa AND ri.id_semester = c.id_semester) AS ditandatangani
      FROM rapor_catatan c
      JOIN siswa si ON si.id = c.id_siswa
      JOIN semester sm ON sm.id = c.id_semester
      JOIN tahun_ajaran ta ON ta.id = sm.id_tahun_ajaran
      WHERE c.id = ${s.id_record_asal}::uuid AND c.status_rapor = 'DISETUJUI'`;
    if (!r) throw new NotFoundException('Dokumen tidak ditemukan atau tanda tangan tidak sah');
    const hasil: HasilVerifikasi = {
      valid: true,
      jenis_dokumen: 'Rapor',
      jenjang: s.jenjang_unit,
      nama_siswa: r.nama_lengkap,
      nomor_induk: r.nis,
      semester: r.semester,
      tahun_ajaran: r.tahun_ajaran,
      ditandatangani_pada: r.ditandatangani ? r.ditandatangani.toISOString() : null,
      sha256_hash: s.sha256_hash,
    };
    return ok(hasil, 'Dokumen asli');
  }
}
