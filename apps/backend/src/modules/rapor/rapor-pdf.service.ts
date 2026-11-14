import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException, StreamableFile } from '@nestjs/common';
import type { HasilAksiRapor, Jenjang, RaporSayaItem, StatusRapor } from '@siakad/shared-types';
import QRCode from 'qrcode';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { ok } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { QueueService, type PdfRenderJob } from '../queue/queue.service';
import { StorageService } from '../storage/storage.service';
import { jalankanPerSiswa } from './galat-db';
import type { AksiRaporDto, RaporPdfQueryDto, RaporSayaQueryDto } from './rapor.dto';
import { bangunHtmlRapor, type DataRaporPdf } from './rapor-html';
import { statusPdf } from './rapor.service';
import { bacaRahasiaTtd, signTtd, tautanVerifikasi } from './ttd.util';

const ROLE_ADMIN = ['SUPER_ADMIN', 'ADMIN_JENJANG'] as const;
const ROLE_LIHAT_SEMUA = [...ROLE_ADMIN, 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH'] as const;

/**
 * Persetujuan rapor dan PDF ber-QR (F5-06, API_AND_DB_LOGIC.md §4.3, USL-018: berkas di disk VPS 2, bukan R2).
 *
 * Alur setujui, per siswa dan per transaksi:
 *   1. `sp_setujui_rapor` (satu transaksi): rapor terkunci, `storage_objects` PENDING + immutable. Trigger KEP-21 memindahkan siswa.
 *      Service TIDAK menulis kenaikan kelas.
 *   2. Setelah commit: HTML rapor + QR dirakit di sini (rahasia HMAC hanya di backend) dan dikirim ke antrean `pdf-render`.
 *   3. pdf-worker (tanpa akses DB) merender PDF lalu mengirimnya ke `PUT /internal/pdf/:id_storage`; `terimaPdf` menyimpan lewat
 *      `StorageService`, lalu memanggil `sp_lampirkan_pdf_ttd` (ATTACHED + SHA-256).
 * Bila Redis gagal setelah commit, data tetap terkunci dan status siswa `DIPROSES`; pengiriman ulang (jobId = id_storage mencegah
 * duplikasi) adalah pekerjaan scheduler PENDING > 10 menit (di luar MVP).
 */
@Injectable()
export class RaporPdfService {
  private readonly log = new Logger(RaporPdfService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly manager: PrismaManager,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
  ) {}

  // ─── Setujui ─────────────────────────────────────────────────────

  async setujui(dto: AksiRaporDto, user: AuthUser, aktor: Aktor) {
    // Gagal cepat SEBELUM mengunci apa pun: tanpa rahasia HMAC atau penyimpanan, rapor terkunci tidak akan pernah punya PDF.
    try {
      bacaRahasiaTtd();
    } catch {
      throw new ServiceUnavailableException('HMAC_SIGNATURE_SECRET belum diisi: rapor tidak bisa disetujui');
    }
    const bucket = this.storage.bucketAktif();
    const jenjang = this.tenant.jenjang;
    const tahun = new Date().getUTCFullYear();
    const idStorageSiswa = new Map<string, string>();

    const hasil: HasilAksiRapor = await jalankanPerSiswa(dto.id_siswa, async (idSiswa) => {
      const idStorage = randomUUID();
      const key = `${jenjang.toLowerCase()}/rapor/${tahun}/${idStorage}`;
      await this.tenant.transaksi(aktor, async (tx) => {
        await tx.$queryRaw`
          SELECT sp_setujui_rapor(${idSiswa}::uuid, ${dto.id_semester}::uuid, ${user.sub}::uuid, ${idStorage}::uuid, ${bucket}::varchar, ${key}::varchar)`;
      });
      idStorageSiswa.set(idSiswa, idStorage);
    });

    // Setelah commit. Kegagalan merakit atau mengirim job tidak membatalkan persetujuan (data sudah terkunci).
    for (const [idSiswa, idStorage] of idStorageSiswa) {
      try {
        const job = await this.rakitJob(idSiswa, dto.id_semester, idStorage, user, jenjang);
        await this.queue.enqueuePdfRender(idStorage, { ...job });
      } catch (e) {
        this.log.error(`PDF rapor ${idSiswa} gagal diantrekan (id_storage ${idStorage}), kirim ulang oleh scheduler: ${(e as Error).message}`);
      }
    }
    return ok(hasil, `${hasil.berhasil} rapor disetujui, ${hasil.gagal} gagal. PDF sedang diproses`);
  }

  /** Data rapor (setelah terkunci), QR, lalu HTML. QR = tautan verifikasi publik bertanda HMAC atas identitas rapor_catatan. */
  private async rakitJob(idSiswa: string, idSemester: string, idStorage: string, user: AuthUser, jenjang: Jenjang): Promise<PdfRenderJob> {
    const db = this.tenant.db;
    const catatan = await db.raporCatatan.findUnique({
      where: { id_siswa_id_semester: { id_siswa: idSiswa, id_semester: idSemester } },
      include: {
        siswa: { select: { nama_lengkap: true, nisn: true, nis: true } },
        semester: { select: { nama: true, tahun_ajaran: { select: { nama: true } } } },
        rombel: { select: { nama_rombel: true, wali_kelas: { select: { nama_lengkap: true } } } },
      },
    });
    if (!catatan) throw new NotFoundException('Catatan rapor tidak ditemukan');
    const mapel = await db.$queryRaw<{ nama_mapel_rapor: string; nilai_akhir_angka: unknown; predikat: string | null; deskripsi_capaian: string | null }[]>`
      SELECT v.nama_mapel_rapor, v.nilai_akhir_angka, v.predikat, v.deskripsi_capaian
      FROM v_rapor_intrakurikuler v
      WHERE v.id_siswa = ${idSiswa}::uuid AND v.id_semester = ${idSemester}::uuid AND v.jenis_rapor = 'SAS'
      ORDER BY v.urutan_rapor NULLS LAST, v.nama_mapel_rapor`;
    const [unit, penyetuju] = await Promise.all([
      this.tenant.yayasan.unitJenjang.findUnique({ where: { kode_jenjang: jenjang }, select: { nama_jenjang: true } }),
      this.tenant.yayasan.user.findUnique({ where: { id: user.sub }, select: { nama_lengkap: true } }),
    ]);

    const hmac = signTtd(jenjang, 'RAPOR', catatan.id, idStorage);
    const tautan = tautanVerifikasi(process.env.PUBLIC_API_URL ?? 'http://localhost:3000', idStorage, hmac);
    const data: DataRaporPdf = {
      sekolah: unit?.nama_jenjang ?? `Yayasan ${jenjang}`,
      jenjang,
      siswa: {
        nama_lengkap: catatan.siswa.nama_lengkap, nisn: catatan.siswa.nisn, nis: catatan.siswa.nis,
        kelas: catatan.rombel.nama_rombel, semester: catatan.semester.nama, tahun_ajaran: catatan.semester.tahun_ajaran.nama,
      },
      mapel: mapel.map((m) => ({
        nama: m.nama_mapel_rapor, nilai: m.nilai_akhir_angka === null ? null : Number(m.nilai_akhir_angka), predikat: m.predikat, deskripsi: m.deskripsi_capaian,
      })),
      catatan: {
        catatan_wali_kelas: catatan.catatan_wali_kelas, sakit: catatan.sakit, izin: catatan.izin, alpha: catatan.alpha,
        keputusan: catatan.keputusan, wali_kelas: catatan.rombel.wali_kelas?.nama_lengkap ?? null,
      },
      ttd: {
        penyetuju: penyetuju?.nama_lengkap ?? null,
        tanggal: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }),
        qr_data_url: await QRCode.toDataURL(tautan, { margin: 1, width: 240, errorCorrectionLevel: 'M' }),
        tautan,
      },
    };
    return { id_storage: idStorage, jenjang, nama_berkas: `rapor-${catatan.siswa.nis}.pdf`, html: bangunHtmlRapor(data) };
  }

  // ─── Portal siswa dan unduhan ────────────────────────────────────

  /** Semester yang pernah diikuti siswa beserta status dan kesiapan PDF. Isi nilai tidak ditampilkan (SO-02: PDF satu-satunya bentuk). */
  async saya(q: RaporSayaQueryDto, user: AuthUser) {
    const idSiswa = await this.siswaMilikUser(q.id_siswa, user);
    const baris = await this.tenant.db.$queryRaw<{ id_semester: string; nama_semester: string; nama_tahun_ajaran: string; status_rapor: StatusRapor; pdf_siap: boolean }[]>`
      SELECT sm.id AS id_semester, sm.nama AS nama_semester, ta.nama AS nama_tahun_ajaran, COALESCE(c.status_rapor, 'DRAFT') AS status_rapor,
             EXISTS (SELECT 1 FROM rapor_intrakurikuler r WHERE r.id_siswa = ${idSiswa}::uuid AND r.id_semester = sm.id AND r.id_storage_object_pdf IS NOT NULL) AS pdf_siap
      FROM (SELECT DISTINCT ro.id_semester FROM penempatan_siswa ps JOIN rombel ro ON ro.id = ps.id_rombel WHERE ps.id_siswa = ${idSiswa}::uuid) x
      JOIN semester sm ON sm.id = x.id_semester
      JOIN tahun_ajaran ta ON ta.id = sm.id_tahun_ajaran
      LEFT JOIN rapor_catatan c ON c.id_siswa = ${idSiswa}::uuid AND c.id_semester = sm.id
      ORDER BY sm.tgl_mulai DESC`;
    const hasil: RaporSayaItem[] = baris.map((b) => ({
      id_siswa: idSiswa, id_semester: b.id_semester, nama_semester: b.nama_semester, nama_tahun_ajaran: b.nama_tahun_ajaran,
      status_rapor: b.status_rapor, pdf: statusPdf(b.status_rapor, b.pdf_siap),
    }));
    return ok(hasil);
  }

  /** Mengalirkan PDF dari disk setelah cek hak (USL-018, menggantikan presigned URL R2). Hanya bila `ATTACHED`. */
  async bukaPdf(idSiswa: string, q: RaporPdfQueryDto, user: AuthUser): Promise<StreamableFile> {
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;
    const [row] = await db.$queryRaw<{ status_rapor: StatusRapor; id_rombel: string; nis: string; id_pdf: string | null }[]>`
      SELECT c.status_rapor, c.id_rombel, s.nis,
             (SELECT r.id_storage_object_pdf FROM rapor_intrakurikuler r
              WHERE r.id_siswa = c.id_siswa AND r.id_semester = c.id_semester AND r.id_storage_object_pdf IS NOT NULL LIMIT 1) AS id_pdf
      FROM rapor_catatan c JOIN siswa s ON s.id = c.id_siswa
      WHERE c.id_siswa = ${idSiswa}::uuid AND c.id_semester = ${q.id_semester}::uuid`;
    if (!row) throw new NotFoundException('Rapor belum tersedia');

    if (hasRole(user, [...ROLE_LIHAT_SEMUA], jenjang)) {
      // boleh melihat semua rombel
    } else if (hasRole(user, ['WALI_KELAS'], jenjang)) {
      const rombel = await db.rombel.findUnique({ where: { id: row.id_rombel }, select: { wali_kelas: { select: { id_user: true } } } });
      if (rombel?.wali_kelas?.id_user !== user.sub) throw new ForbiddenException('Anda bukan wali kelas rombel ini');
    } else if (hasRole(user, ['SISWA', 'ORANG_TUA'], jenjang)) {
      await this.siswaMilikUser(idSiswa, user); // melempar 403 bila bukan siswa itu sendiri atau anaknya
    } else {
      throw new ForbiddenException('Role Anda tidak diizinkan');
    }

    if (!row.id_pdf) {
      if (row.status_rapor === 'DISETUJUI') throw new ConflictException('PDF rapor sedang diproses. Coba lagi beberapa menit lagi');
      throw new NotFoundException('Rapor belum disetujui');
    }
    const b = await this.storage.buka(row.id_pdf);
    return new StreamableFile(b.stream, {
      type: 'application/pdf',
      disposition: `inline; filename="rapor-${row.nis}.pdf"`,
      ...(b.ukuran !== null ? { length: b.ukuran } : {}),
    });
  }

  // ─── Penerimaan PDF dari pdf-worker ──────────────────────────────

  /**
   * Dipanggil endpoint internal. Menyimpan PDF ke objek PENDING lewat StorageService (kunci ditetapkan database), lalu
   * `sp_lampirkan_pdf_ttd` (SECURITY DEFINER, idempoten). Tanpa konteks aktor: ini proses internal, bukan pengguna.
   */
  async terimaPdf(idStorage: string, body: Readable) {
    const r = await this.storage.simpanPdfBertanda(idStorage, body);
    if (!r.jenjang) throw new NotFoundException('Objek PDF tidak punya jenjang');
    const db = this.manager.jenjang(r.jenjang as Jenjang);
    const [x] = await db.$queryRaw<{ dilampirkan: boolean }[]>`
      SELECT sp_lampirkan_pdf_ttd(${idStorage}::uuid, ${r.sha256}::varchar, ${r.ukuran}::bigint) AS dilampirkan`;
    return ok({ id_storage: idStorage, sha256: r.sha256, ukuran: r.ukuran, dilampirkan: x?.dilampirkan ?? false }, 'PDF rapor dilampirkan');
  }

  // ─── Hak siswa/orang tua ─────────────────────────────────────────

  /** SISWA: dirinya sendiri. ORANG_TUA: `id_siswa` wajib dan harus anaknya (jangan percaya id dari klien: CLAUDE.md §4). */
  private async siswaMilikUser(idSiswa: string | undefined, user: AuthUser): Promise<string> {
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;
    if (hasRole(user, ['SISWA'], jenjang)) {
      const s = await db.siswa.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
      if (!s || (idSiswa && idSiswa !== s.id)) throw new ForbiddenException('Bukan rapor Anda');
      return s.id;
    }
    if (hasRole(user, ['ORANG_TUA'], jenjang)) {
      if (!idSiswa) throw new ForbiddenException('id_siswa anak wajib dikirim');
      const anak = await db.siswaOrtu.findFirst({ where: { id_siswa: idSiswa, orang_tua: { id_user: user.sub } }, select: { id: true } });
      if (!anak) throw new ForbiddenException('Siswa ini bukan anak Anda');
      return idSiswa;
    }
    throw new ForbiddenException('Role Anda tidak diizinkan');
  }
}
