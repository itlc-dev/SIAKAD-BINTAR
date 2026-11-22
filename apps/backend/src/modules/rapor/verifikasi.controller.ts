import { BadRequestException, Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Jenjang } from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import { Public } from '../../common/guards/access';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { uraiToken, uraiTokenKwitansi, verifyTtd } from './ttd.util';

/** Hasil verifikasi untuk pemindai QR (Rapor F5-07 & Kwitansi PRM-04). Sengaja TANPA nilai siswa (API_AND_DB_LOGIC.md §4.3). */
export interface HasilVerifikasi {
  valid: true;
  jenis_dokumen: 'Rapor' | 'Kwitansi Pembayaran';
  jenjang: string;
  nama_siswa: string;
  nomor_induk: string;
  semester: string;
  tahun_ajaran: string;
  ditandatangani_pada: string | null;
  /** SHA-256 berkas resmi; null selama PDF belum dilampirkan atau untuk kwitansi cetak. */
  sha256_hash: string | null;
  /** Khusus Kwitansi Pembayaran (PRM-04). */
  no_kwitansi?: string;
  nominal_bayar?: number;
  metode_pembayaran?: string;
  uraian?: string;
  petugas?: string;
}

interface BarisStorage { jenjang_unit: string | null; modul_asal: string | null; id_record_asal: string | null; sha256_hash: string | null }
interface BarisRapor { nama_lengkap: string; nis: string; semester: string; tahun_ajaran: string; ditandatangani: Date | null }
interface BarisKwitansi {
  no_kwitansi: string; nominal_bayar: unknown; metode_pembayaran: string; created_at: Date;
  nama_lengkap: string; nis: string | null; jenis_tagihan: string; bulan: string | null;
  semester: string; tahun_ajaran: string; nama_petugas: string;
}

/**
 * GET /verifikasi/:token (F5-07, PRM-04, publik tanpa login). Mendukung dua jenis token bertanda HMAC:
 * - Rapor: `{id_storage}.{HMAC}`
 * - Kwitansi: `kw-{jenjang}-{id_pembayaran}.{HMAC}`
 * Token palsu, id tak dikenal, dan identitas tidak cocok semuanya dijawab 404 yang sama.
 */
@ApiTags('verifikasi')
@Controller('verifikasi')
export class VerifikasiController {
  constructor(private readonly manager: PrismaManager) {}

  @ApiOperation({ summary: 'GET /verifikasi/:token', description: 'SQL: storage_objects / pembayaran. Publik. Memeriksa keaslian rapor atau kwitansi pembayaran dari QR.' })
  @Public() @Get(':token')
  async periksa(@Param('token') token: string) {
    const kw = uraiTokenKwitansi(token);
    if (kw) {
      if (!verifyTtd(kw.hmac, kw.jenjang, 'KWITANSI', kw.idPembayaran, kw.idPembayaran)) {
        throw new NotFoundException('Dokumen tidak ditemukan atau tanda tangan tidak sah');
      }
      const [p] = await this.manager.jenjang(kw.jenjang).$queryRaw<BarisKwitansi[]>`
        SELECT p.no_kwitansi, p.nominal_bayar, p.metode_pembayaran, p.created_at,
               si.nama_lengkap, si.nis, j.nama AS jenis_tagihan, t.bulan,
               sm.nama AS semester, ta.nama AS tahun_ajaran, st.nama_lengkap AS nama_petugas
        FROM pembayaran p
        JOIN tagihan_spp t ON t.id = p.id_tagihan
        JOIN jenis_tagihan j ON j.id = t.id_jenis_tagihan
        JOIN semester sm ON sm.id = t.id_semester
        JOIN tahun_ajaran ta ON ta.id = sm.id_tahun_ajaran
        JOIN siswa si ON si.id = t.id_siswa
        JOIN shift_kasir sk ON sk.id = p.id_shift_kasir
        JOIN staf st ON st.id = sk.id_petugas
        WHERE p.id = ${kw.idPembayaran}::uuid`;
      if (!p) throw new NotFoundException('Dokumen tidak ditemukan atau tanda tangan tidak sah');
      const hasil: HasilVerifikasi = {
        valid: true,
        jenis_dokumen: 'Kwitansi Pembayaran',
        jenjang: kw.jenjang,
        nama_siswa: p.nama_lengkap,
        nomor_induk: p.nis ?? '-',
        semester: p.semester,
        tahun_ajaran: p.tahun_ajaran,
        ditandatangani_pada: p.created_at.toISOString(),
        sha256_hash: null,
        no_kwitansi: p.no_kwitansi,
        nominal_bayar: Number(p.nominal_bayar),
        metode_pembayaran: p.metode_pembayaran,
        uraian: p.bulan ? `${p.jenis_tagihan} (${p.bulan})` : p.jenis_tagihan,
        petugas: p.nama_petugas,
      };
      return ok(hasil, 'Dokumen asli');
    }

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
