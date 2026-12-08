import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, type OnModuleInit, ServiceUnavailableException, StreamableFile } from '@nestjs/common';
import {
  JENJANG_LIST, namaSemester, type HasilAksiRapor, type Jenjang, type KeputusanRapor, type RaporSayaItem, type StatusRapor,
  type TranskripMapelItem, type TranskripNilaiSiswa, type TranskripSemesterItem,
} from '@siakad/shared-types';
import QRCode from 'qrcode';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { ok } from '../../common/api-result';
import { MemoryCache } from '../../common/cache';
import { type AuthUser, hasRole } from '../../common/guards/access';
import { hitungSisaSppSemester } from '../../common/spp-gate';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { QueueService, type PdfRenderJob } from '../queue/queue.service';
import { StorageService } from '../storage/storage.service';
import { jalankanPerSiswa } from './galat-db';
import type { AksiRaporDto, RaporPdfQueryDto, RaporSayaQueryDto, TranskripPdfQueryDto } from './rapor.dto';
import { bangunHtmlRapor, type DataRaporPdf } from './rapor-html';
import { statusPdf } from './rapor.service';
import { bangunPdfTranskrip } from './transkrip-pdf';
import { bacaRahasiaTtd, signTtd, tautanHalamanVerifikasi, tautanVerifikasi } from './ttd.util';

/**
 * Logo biru untuk watermark rapor (`apps/backend/assets/logo-bintar-biru.png`, sumber: LogoBINTARJA_Biru.jpg). Dibaca sekali lalu
 * disimpan sebagai data URL karena pdf-worker memblokir semua jaringan. Berkas hilang = rapor tetap dibuat tanpa watermark.
 */
let watermarkCache: string | null | undefined;
export function watermarkRapor(): string | null {
  if (watermarkCache !== undefined) return watermarkCache;
  try {
    const kandidat = [
      ...(typeof __dirname !== 'undefined' ? [join(__dirname, '../../../assets/logo-bintar-biru.png')] : []),
      join(process.cwd(), 'assets/logo-bintar-biru.png'),
      join(process.cwd(), 'apps/backend/assets/logo-bintar-biru.png'),
    ];
    const berkas = kandidat.find((p) => existsSync(p));
    if (!berkas) throw new Error(`Berkas tidak ditemukan di: ${kandidat.join(', ')}`);
    watermarkCache = `data:image/png;base64,${readFileSync(berkas).toString('base64')}`;
  } catch (e) {
    if (process.env.NODE_ENV !== 'test') {
      new Logger('watermarkRapor').warn(`Logo watermark rapor gagal dibaca: ${(e as Error).message}`);
    }
    watermarkCache = null;
  }
  return watermarkCache;
}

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
 * Bila Redis gagal setelah commit, data tetap terkunci dan status siswa `DIPROSES`. Job berulang `kirim-ulang-pdf-rapor` (BUG-032)
 * merakit ulang dan mengirim ulang objek yang masih PENDING lebih dari `PDF_KIRIM_ULANG_MENIT` menit (bawaan 10).
 */
@Injectable()
export class RaporPdfService implements OnModuleInit {
  private readonly log = new Logger(RaporPdfService.name);
  private readonly cacheAlamatUnit = new MemoryCache<string | null>({ ttlMs: 10 * 60_000, maxEntries: 16 });

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly manager: PrismaManager,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
  ) {}

  private alamatUnit(jenjang: Jenjang): Promise<string | null> {
    return this.cacheAlamatUnit.getOrLoad(jenjang, async () => {
      const unit = await this.manager.yayasan.unitJenjang.findUnique({ where: { kode_jenjang: jenjang }, select: { alamat: true } });
      return unit?.alamat?.trim() || null;
    });
  }

  /** Menjadwalkan pengiriman ulang PDF yang macet (BUG-032). Tidak berjalan di Jest atau bila `PDF_KIRIM_ULANG=off`. */
  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.PDF_KIRIM_ULANG === 'off') return;
    const detik = Number(process.env.PDF_KIRIM_ULANG_SETIAP_DETIK ?? 120);
    void this.queue
      .jadwalkan('kirim-ulang-pdf-rapor', Math.max(10, detik) * 1000, () => this.kirimUlangPending())
      .catch((e: Error) => this.log.error(`Jadwal kirim ulang PDF gagal dibuat: ${e.message}`));
  }

  /**
   * Merakit ulang dan mengirim ulang PDF rapor yang masih PENDING lebih dari `menit` menit (BUG-032). Penyetuju dan tanggal tanda tangan
   * diambil dari audit persetujuan (`audit_log`), bukan waktu pengiriman ulang. Rapor yang belum `DISETUJUI` dilewati.
   */
  async kirimUlangPending(menit = Number(process.env.PDF_KIRIM_ULANG_MENIT ?? 10)) {
    const hasil = { dikirim: 0, masih_antre: 0, dilewati: 0, gagal: 0 };
    const baris = await this.manager.yayasan.$queryRaw<{ id: string; jenjang_unit: string | null; id_record_asal: string | null }[]>`
      SELECT id, jenjang_unit, id_record_asal FROM storage_objects
      WHERE is_immutable_signed_pdf AND modul_asal = 'RAPOR' AND status_berkas = 'PENDING'
        AND created_at < now() - make_interval(mins => ${Math.max(0, Math.floor(menit))}::int)
      ORDER BY created_at LIMIT 200`;
    for (const b of baris) {
      const jenjang = JENJANG_LIST.find((j) => j === b.jenjang_unit);
      if (!jenjang || !b.id_record_asal) { hasil.dilewati++; continue; }
      try {
        const db = this.manager.jenjang(jenjang);
        const [c, [audit]] = await Promise.all([
          db.raporCatatan.findUnique({ where: { id: b.id_record_asal }, select: { id_siswa: true, id_semester: true, status_rapor: true } }),
          this.manager.yayasan.$queryRaw<{ id_user: string | null; created_at: Date }[]>`
            SELECT id_user, created_at FROM audit_log
            WHERE tabel_target = 'rapor_catatan' AND id_record_target = ${b.id_record_asal}::uuid
              AND data_sesudah->>'status_rapor' = 'DISETUJUI'
            ORDER BY created_at DESC LIMIT 1`,
        ]);
        if (!c || c.status_rapor !== 'DISETUJUI') { hasil.dilewati++; continue; }
        const job = await this.rakitJob(c.id_siswa, c.id_semester, b.id, audit?.id_user ?? null, jenjang, audit?.created_at ?? new Date());
        const r = await this.queue.kirimUlangPdfRender(b.id, { ...job });
        if (r === 'dikirim') hasil.dikirim++; else hasil.masih_antre++;
      } catch (e) {
        hasil.gagal++;
        this.log.error(`Kirim ulang PDF ${b.id} gagal: ${(e as Error).message}`);
      }
    }
    if (hasil.dikirim || hasil.gagal) this.log.log(`Kirim ulang PDF rapor: ${JSON.stringify(hasil)}`);
    return hasil;
  }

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

    const penyetujuNama = idStorageSiswa.size > 0 && typeof this.manager.yayasan?.user?.findUnique === 'function'
      ? (await this.manager.yayasan.user.findUnique({ where: { id: user.sub }, select: { nama_lengkap: true } }))?.nama_lengkap ?? null
      : undefined;

    // Setelah commit. Kegagalan merakit atau mengirim job tidak membatalkan persetujuan (data sudah terkunci).
    for (const [idSiswa, idStorage] of idStorageSiswa) {
      try {
        const job = await this.rakitJob(idSiswa, dto.id_semester, idStorage, user.sub, jenjang, new Date(), penyetujuNama);
        await this.queue.enqueuePdfRender(idStorage, { ...job });
      } catch (e) {
        this.log.error(`PDF rapor ${idSiswa} gagal diantrekan (id_storage ${idStorage}), kirim ulang oleh scheduler: ${(e as Error).message}`);
      }
    }
    return ok(hasil, `${hasil.berhasil} rapor disetujui, ${hasil.gagal} gagal. PDF sedang diproses`);
  }

  /** Data rapor (setelah terkunci), QR, lalu HTML. QR = tautan verifikasi publik bertanda HMAC atas identitas rapor_catatan. */
  // Tanpa konteks request: dipakai juga oleh pengiriman ulang terjadwal (BUG-032), jadi client diambil dari PrismaManager per jenjang.
  private async rakitJob(
    idSiswa: string, idSemester: string, idStorage: string, idPenyetuju: string | null, jenjang: Jenjang,
    waktuTtd = new Date(), penyetujuNama?: string | null,
  ): Promise<PdfRenderJob> {
    const db = this.manager.jenjang(jenjang);
    const [catatan, mapel, ekstra, alamatUnit, penyetuju] = await Promise.all([
      db.raporCatatan.findUnique({
        where: { id_siswa_id_semester: { id_siswa: idSiswa, id_semester: idSemester } },
        include: {
          siswa: { select: { nama_lengkap: true, nisn: true, nis: true } },
          semester: { select: { nama: true, tahun_ajaran: { select: { nama: true } } } },
          rombel: { select: { nama_rombel: true, wali_kelas: { select: { nama_lengkap: true } }, kelas: { select: { fase: true, tingkat: true } } } },
        },
      }),
      db.$queryRaw<{
        nama_mapel_rapor: string;
        nilai_akhir_angka: unknown;
        predikat: string | null;
        deskripsi_capaian: string | null;
        kelompok_mapel: string;
        nama_induk: string | null;
        jenis_kurikulum: string;
        kkm?: unknown;
        nilai_pengetahuan?: unknown;
        predikat_pengetahuan?: string | null;
        deskripsi_pengetahuan?: string | null;
        nilai_keterampilan?: unknown;
        predikat_keterampilan?: string | null;
        deskripsi_keterampilan?: string | null;
      }[]>`
        SELECT v.nama_mapel_rapor, v.nilai_akhir_angka, v.predikat, v.deskripsi_capaian, v.kelompok_mapel, v.jenis_kurikulum,
               v.kkm, v.nilai_pengetahuan, v.predikat_pengetahuan, v.deskripsi_pengetahuan,
               v.nilai_keterampilan, v.predikat_keterampilan, v.deskripsi_keterampilan,
               COALESCE(ind.nama_rapor, ind.nama_mapel) AS nama_induk
        FROM v_rapor_intrakurikuler v
        LEFT JOIN mata_pelajaran ind ON ind.id = v.id_induk
        WHERE v.id_siswa = ${idSiswa}::uuid AND v.id_semester = ${idSemester}::uuid AND v.jenis_rapor = 'SAS'
        ORDER BY v.urutan_rapor NULLS LAST, v.nama_mapel_rapor`,
      db.raporEkstra.findMany({
        where: { id_siswa: idSiswa, id_semester: idSemester },
        orderBy: { nama_ekstrakurikuler: 'asc' },
        select: { nama_ekstrakurikuler: true, predikat: true, deskripsi: true },
      }),
      this.alamatUnit(jenjang),
      penyetujuNama !== undefined
        ? Promise.resolve(penyetujuNama ? { nama_lengkap: penyetujuNama } : null)
        : (idPenyetuju ? this.manager.yayasan.user.findUnique({ where: { id: idPenyetuju }, select: { nama_lengkap: true } }) : Promise.resolve(null)),
    ]);
    if (!catatan) throw new NotFoundException('Catatan rapor tidak ditemukan');
    const adalahK13 = mapel[0]?.jenis_kurikulum === 'K13';
    const sikapK13 = adalahK13
      ? await db.raporSikapK13.findUnique({
          where: { id_siswa_id_semester: { id_siswa: idSiswa, id_semester: idSemester } },
          select: { predikat_spiritual: true, deskripsi_spiritual: true, predikat_sosial: true, deskripsi_sosial: true },
        })
      : null;
    // Kolom sakit/izin/alpha di rapor_catatan bawaannya 0, jadi 0 semua berarti wali kelas belum mengisi. Pada kasus itu kehadiran diambil
    // dari rekap absensi bulanan (sama seperti daftar catatan di RaporService.catatan), supaya PDF tidak mencetak 0 padahal ada absensi.
    let { sakit, izin, alpha } = catatan;
    if (sakit + izin + alpha === 0) {
      const [rekap] = await db.$queryRaw<{ sakit: number; izin: number; alpha: number }[]>`
        SELECT COALESCE(sum(total_sakit), 0)::int AS sakit, COALESCE(sum(total_izin), 0)::int AS izin, COALESCE(sum(total_alpha), 0)::int AS alpha
        FROM rekap_absensi_bulanan WHERE id_siswa = ${idSiswa}::uuid AND id_semester = ${idSemester}::uuid`;
      if (rekap) ({ sakit, izin, alpha } = rekap);
    }

    const hmac = signTtd(jenjang, 'RAPOR', catatan.id, idStorage);
    // GAP-21: QR menunjuk ke halaman PUB-05 bila PUBLIC_WEB_URL diisi; tanpa itu tetap ke API (yang mengalihkan peramban ke halaman).
    const web = process.env.PUBLIC_WEB_URL?.trim();
    const tautan = web ? tautanHalamanVerifikasi(web, `${idStorage}.${hmac}`) : tautanVerifikasi(process.env.PUBLIC_API_URL ?? 'http://localhost:3000', idStorage, hmac);
    const data: DataRaporPdf = {
      // SEMENTARA: nama resmi sekolah dan alamat belum ada di unit_jenjang (alamat kosong di seed). Nama disusun dari kode jenjang,
      // alamat memakai alamat sekolah pada contoh rapor sampai admin mengisinya.
      sekolah: `${jenjang} Swasta Bina Taruna Medan`,
      jenjang,
      alamat: alamatUnit || 'Jl. Marelan Raya III No. 100',
      kurikulum: adalahK13 ? '2013' : 'Merdeka',
      watermark_data_url: watermarkRapor(),
      siswa: {
        nama_lengkap: catatan.siswa.nama_lengkap, nisn: catatan.siswa.nisn, nis: catatan.siswa.nis,
        kelas: catatan.rombel.nama_rombel, fase: catatan.rombel.kelas.fase, semester: catatan.semester.nama, tahun_ajaran: catatan.semester.tahun_ajaran.nama,
      },
      mapel: mapel.map((m) => ({
        nama: m.nama_mapel_rapor, nilai: m.nilai_akhir_angka === null ? null : Number(m.nilai_akhir_angka), predikat: m.predikat, deskripsi: m.deskripsi_capaian,
        kelompok: m.kelompok_mapel, induk: m.nama_induk,
        ...(m.jenis_kurikulum === 'K13' ? {
          kkm: m.kkm === null || m.kkm === undefined ? null : Number(m.kkm),
          nilai_pengetahuan: m.nilai_pengetahuan === null || m.nilai_pengetahuan === undefined ? null : Number(m.nilai_pengetahuan),
          predikat_pengetahuan: m.predikat_pengetahuan ?? null,
          deskripsi_pengetahuan: m.deskripsi_pengetahuan ?? null,
          nilai_keterampilan: m.nilai_keterampilan === null || m.nilai_keterampilan === undefined ? null : Number(m.nilai_keterampilan),
          predikat_keterampilan: m.predikat_keterampilan ?? null,
          deskripsi_keterampilan: m.deskripsi_keterampilan ?? null,
        } : {}),
      })),
      ekstra: ekstra.map((e) => ({ nama: e.nama_ekstrakurikuler, predikat: e.predikat, keterangan: e.deskripsi })),
      ...(adalahK13 ? { sikap_k13: sikapK13 } : {}),
      catatan: {
        catatan_wali_kelas: catatan.catatan_wali_kelas, sakit, izin, alpha,
        keputusan: catatan.keputusan, wali_kelas: catatan.rombel.wali_kelas?.nama_lengkap ?? null,
        tingkat: Number.parseInt(catatan.rombel.kelas.tingkat, 10) || null,
      },
      ttd: {
        penyetuju: penyetuju?.nama_lengkap ?? null,
        tanggal: waktuTtd.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }),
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
    const baris = await this.tenant.db.$queryRaw<{ id_semester: string; semester_ke: number; nama_tahun_ajaran: string; status_rapor: StatusRapor; pdf_siap: boolean }[]>`
      SELECT sm.id AS id_semester, sm.semester_ke, ta.nama AS nama_tahun_ajaran, COALESCE(c.status_rapor, 'DRAFT') AS status_rapor,
             EXISTS (SELECT 1 FROM rapor_intrakurikuler r WHERE r.id_siswa = ${idSiswa}::uuid AND r.id_semester = sm.id AND r.id_storage_object_pdf IS NOT NULL) AS pdf_siap
      FROM (SELECT DISTINCT ro.id_semester FROM penempatan_siswa ps JOIN rombel ro ON ro.id = ps.id_rombel WHERE ps.id_siswa = ${idSiswa}::uuid) x
      JOIN semester sm ON sm.id = x.id_semester
      JOIN tahun_ajaran ta ON ta.id = sm.id_tahun_ajaran
      LEFT JOIN rapor_catatan c ON c.id_siswa = ${idSiswa}::uuid AND c.id_semester = sm.id
      ORDER BY sm.tgl_mulai DESC`;
    const hasil: RaporSayaItem[] = baris.map((b) => ({
      id_siswa: idSiswa, id_semester: b.id_semester, nama_semester: namaSemester(b.semester_ke), nama_tahun_ajaran: b.nama_tahun_ajaran,
      status_rapor: b.status_rapor, pdf: statusPdf(b.status_rapor, b.pdf_siap),
    }));
    return ok(hasil);
  }

  /**
   * Transkrip Nilai portal siswa (SO-02): menampilkan rincian nilai per mata pelajaran hanya untuk semester
   * yang rapornya sudah berstatus `DISETUJUI` Kepala Sekolah. Semester yang belum disetujui tetap muncul sebagai
   * informasi status dengan `mapel: []` agar nilai mentah tidak bocor sebelum pengesahan.
   */
  async transkripSaya(q: RaporSayaQueryDto, user: AuthUser) {
    const idSiswa = await this.siswaMilikUser(q.id_siswa, user);
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;

    const [siswa, unit, barisSem] = await Promise.all([
      db.siswa.findFirst({ where: { id: idSiswa, deleted_at: null }, select: { id: true, nama_lengkap: true, nis: true, nisn: true } }),
      this.manager.yayasan.unitJenjang.findUnique({ where: { kode_jenjang: jenjang }, select: { alamat: true } }),
      db.$queryRaw<{
        id_semester: string;
        kode_tahun_ajaran: string;
        nama_tahun_ajaran: string;
        semester_ke: number;
        nama_semester: string;
        nama_rombel: string;
        tingkat: string | null;
        fase: string | null;
        status_rapor: StatusRapor;
        sisa_spp: unknown;
        sakit: number;
        izin: number;
        alpha: number;
        catatan_wali_kelas: string | null;
        keputusan: KeputusanRapor | null;
      }[]>`
        SELECT DISTINCT ON (sm.id)
               sm.id AS id_semester, ta.kode AS kode_tahun_ajaran, ta.nama AS nama_tahun_ajaran,
               sm.semester_ke, sm.nama AS nama_semester, ro.nama_rombel, kl.tingkat, kl.fase,
               COALESCE(c.status_rapor, 'DRAFT') AS status_rapor,
               COALESCE(spp.sisa, 0) AS sisa_spp,
               CASE WHEN COALESCE(c.sakit, 0) + COALESCE(c.izin, 0) + COALESCE(c.alpha, 0) > 0 THEN c.sakit ELSE COALESCE(rk.sakit, 0)::int END AS sakit,
               CASE WHEN COALESCE(c.sakit, 0) + COALESCE(c.izin, 0) + COALESCE(c.alpha, 0) > 0 THEN c.izin ELSE COALESCE(rk.izin, 0)::int END AS izin,
               CASE WHEN COALESCE(c.sakit, 0) + COALESCE(c.izin, 0) + COALESCE(c.alpha, 0) > 0 THEN c.alpha ELSE COALESCE(rk.alpha, 0)::int END AS alpha,
               c.catatan_wali_kelas, c.keputusan
        FROM penempatan_siswa ps
        JOIN rombel ro ON ro.id = ps.id_rombel
        JOIN kelas kl ON kl.id = ro.id_kelas
        JOIN semester sm ON sm.id = ro.id_semester
        JOIN tahun_ajaran ta ON ta.id = sm.id_tahun_ajaran
        LEFT JOIN rapor_catatan c ON c.id_siswa = ps.id_siswa AND c.id_semester = sm.id
        LEFT JOIN LATERAL (
          SELECT sum(r.total_sakit) AS sakit, sum(r.total_izin) AS izin, sum(r.total_alpha) AS alpha
          FROM rekap_absensi_bulanan r WHERE r.id_siswa = ps.id_siswa AND r.id_semester = sm.id
        ) rk ON true
        LEFT JOIN LATERAL (
          SELECT sum(t.sisa_tagihan) AS sisa
          FROM tagihan_spp t
          JOIN jenis_tagihan j ON j.id = t.id_jenis_tagihan AND j.kategori = 'SPP'
          WHERE t.id_siswa = ps.id_siswa AND t.id_semester = sm.id AND t.status_tagihan IN ('BELUM_BAYAR', 'SEBAGIAN')
        ) spp ON true
        WHERE ps.id_siswa = ${idSiswa}::uuid
        ORDER BY sm.id, ps.created_at DESC`,
    ]);
    if (!siswa) throw new NotFoundException('Data siswa tidak ditemukan');

    // Urutkan semester terbaru di atas (kode TA desc, semester_ke desc).
    const semUrut = [...barisSem].sort((a, b) => b.kode_tahun_ajaran.localeCompare(a.kode_tahun_ajaran) || b.semester_ke - a.semester_ke);
    const sisaSpp = (s: (typeof barisSem)[number]) => Number(s.sisa_spp ?? 0);
    // Nilai dibuka hanya bila rapor DISETUJUI dan SPP semester itu lunas (tidak ada sisa tagihan SPP).
    const terbuka = (s: (typeof barisSem)[number]) => s.status_rapor === 'DISETUJUI' && sisaSpp(s) <= 0;
    const idDisetujui = semUrut.filter(terbuka).map((s) => s.id_semester);

    const mapelPerSem = new Map<string, TranskripMapelItem[]>();
    const sikapPerSem = new Map<string, {
      predikat_spiritual: 'SB' | 'B' | 'C' | 'K' | null;
      deskripsi_spiritual: string | null;
      predikat_sosial: 'SB' | 'B' | 'C' | 'K' | null;
      deskripsi_sosial: string | null;
    }>();
    if (idDisetujui.length > 0) {
      const barisMapel = await db.$queryRaw<{
        id_semester: string;
        id_mata_pelajaran: string;
        nama_mapel_rapor: string;
        kelompok_mapel: string | null;
        urutan_rapor: number | null;
        jenis_kurikulum: 'MERDEKA' | 'K13';
        nilai_akhir_angka: unknown;
        predikat: string | null;
        deskripsi_capaian: string | null;
        kkm?: unknown;
        nilai_pengetahuan?: unknown;
        predikat_pengetahuan?: string | null;
        deskripsi_pengetahuan?: string | null;
        nilai_keterampilan?: unknown;
        predikat_keterampilan?: string | null;
        deskripsi_keterampilan?: string | null;
      }[]>`
        SELECT v.id_semester, v.id_mata_pelajaran, v.nama_mapel_rapor, v.kelompok_mapel, v.urutan_rapor,
               v.jenis_kurikulum, v.nilai_akhir_angka, v.predikat, v.deskripsi_capaian,
               v.kkm, v.nilai_pengetahuan, v.predikat_pengetahuan, v.deskripsi_pengetahuan,
               v.nilai_keterampilan, v.predikat_keterampilan, v.deskripsi_keterampilan
        FROM v_rapor_intrakurikuler v
        WHERE v.id_siswa = ${idSiswa}::uuid AND v.jenis_rapor = 'SAS'
          AND v.id_semester = ANY(${idDisetujui}::uuid[])
        ORDER BY v.urutan_rapor NULLS LAST, v.nama_mapel_rapor`;

      const semK13 = new Set<string>();
      for (const m of barisMapel) {
        if (m.jenis_kurikulum === 'K13') semK13.add(m.id_semester);
        const list = mapelPerSem.get(m.id_semester) ?? [];
        list.push({
          id_mata_pelajaran: m.id_mata_pelajaran,
          nama_mapel: m.nama_mapel_rapor,
          kelompok_mapel: m.kelompok_mapel,
          urutan_rapor: m.urutan_rapor,
          jenis_kurikulum: m.jenis_kurikulum,
          nilai_akhir_angka: m.nilai_akhir_angka === null || m.nilai_akhir_angka === undefined ? null : Number(m.nilai_akhir_angka),
          predikat: m.predikat,
          deskripsi_capaian: m.deskripsi_capaian,
          ...(m.jenis_kurikulum === 'K13' ? {
            kkm: m.kkm === null || m.kkm === undefined ? null : Number(m.kkm),
            nilai_pengetahuan: m.nilai_pengetahuan === null || m.nilai_pengetahuan === undefined ? null : Number(m.nilai_pengetahuan),
            predikat_pengetahuan: m.predikat_pengetahuan ?? null,
            deskripsi_pengetahuan: m.deskripsi_pengetahuan ?? null,
            nilai_keterampilan: m.nilai_keterampilan === null || m.nilai_keterampilan === undefined ? null : Number(m.nilai_keterampilan),
            predikat_keterampilan: m.predikat_keterampilan ?? null,
            deskripsi_keterampilan: m.deskripsi_keterampilan ?? null,
          } : {}),
        });
        mapelPerSem.set(m.id_semester, list);
      }

      if (semK13.size > 0) {
        const barisSikap = await db.raporSikapK13.findMany({
          where: { id_siswa: idSiswa, id_semester: { in: [...semK13] } },
          select: { id_semester: true, predikat_spiritual: true, deskripsi_spiritual: true, predikat_sosial: true, deskripsi_sosial: true },
        });
        for (const sk of barisSikap) {
          sikapPerSem.set(sk.id_semester, {
            predikat_spiritual: (sk.predikat_spiritual as 'SB' | 'B' | 'C' | 'K' | null) ?? null,
            deskripsi_spiritual: sk.deskripsi_spiritual,
            predikat_sosial: (sk.predikat_sosial as 'SB' | 'B' | 'C' | 'K' | null) ?? null,
            deskripsi_sosial: sk.deskripsi_sosial,
          });
        }
      }
    }

    const semester: TranskripSemesterItem[] = semUrut.map((s) => {
      const disetujui = terbuka(s);
      const mapel = disetujui ? (mapelPerSem.get(s.id_semester) ?? []) : [];
      const angka = mapel.map((m) => m.nilai_akhir_angka).filter((n): n is number => n !== null);
      const rata = angka.length > 0 ? Math.round((angka.reduce((a, b) => a + b, 0) / angka.length) * 100) / 100 : null;
      const sikap = disetujui ? (sikapPerSem.get(s.id_semester) ?? null) : null;
      return {
        id_semester: s.id_semester,
        kode_tahun_ajaran: s.kode_tahun_ajaran,
        nama_tahun_ajaran: s.nama_tahun_ajaran,
        semester_ke: s.semester_ke === 2 ? 2 : 1,
        // Nama semester dibakukan dari semester_ke (data lama bisa saja bernama "Ganjil"/"Genap"); sama dengan labelSemester di UI.
        nama_semester: namaSemester(s.semester_ke),
        nama_rombel: s.nama_rombel,
        tingkat: s.tingkat,
        fase: s.fase,
        status_rapor: s.status_rapor,
        spp_lunas: sisaSpp(s) <= 0,
        sisa_spp: sisaSpp(s),
        mapel,
        rata_rata: disetujui ? rata : null,
        sakit: disetujui ? s.sakit : null,
        izin: disetujui ? s.izin : null,
        alpha: disetujui ? s.alpha : null,
        catatan_wali_kelas: disetujui ? s.catatan_wali_kelas : null,
        keputusan: disetujui ? s.keputusan : null,
        ...(sikap ? { sikap_k13: sikap } : {}),
      };
    });

    const data: TranskripNilaiSiswa = {
      sekolah: `${jenjang} Swasta Bina Taruna Medan`,
      jenjang,
      alamat: unit?.alamat?.trim() || 'Jl. Marelan Raya III No. 100',
      siswa,
      semester,
    };
    return ok(data);
  }

  /** Mengunduh PDF Transkrip Nilai Akademik (desain non-rapor) hanya untuk semester yang rapornya disetujui dan SPP-nya lunas. */
  async unduhPdfTranskrip(q: TranskripPdfQueryDto, user: AuthUser): Promise<StreamableFile> {
    const res = await this.transkripSaya({ id_siswa: q.id_siswa }, user);
    const data = res.data;
    const disetujui = data.semester.filter((s) => s.status_rapor === 'DISETUJUI');
    const kandidat = q.id_semester ? disetujui.filter((s) => s.id_semester === q.id_semester) : disetujui;
    if (kandidat.length === 0) {
      throw new NotFoundException('Transkrip nilai belum tersedia karena rapor belum disetujui');
    }
    // Hanya semester dengan SPP lunas yang boleh dicetak; semester yang masih menunggak dilewati.
    const terpilih = kandidat.filter((s) => s.spp_lunas);
    if (terpilih.length === 0) {
      throw new ForbiddenException('Transkrip nilai belum dapat dibuka: SPP semester ini belum lunas. Selesaikan pembayaran di kasir.');
    }
    const buf = bangunPdfTranskrip({ ...data, semester: terpilih });
    const sufiks = q.id_semester ? `-${terpilih[0]!.kode_tahun_ajaran.replace('/', '-')}-s${terpilih[0]!.semester_ke}` : '';
    return new StreamableFile(buf, {
      type: 'application/pdf',
      disposition: `attachment; filename="transkrip-nilai-${data.siswa.nis}${sufiks}.pdf"`,
      length: buf.length,
    });
  }

  /** Mengalirkan PDF rapor resmi dari disk setelah cek hak (USL-018) dan gerbang pelunasan SPP untuk orang tua. Role SISWA murni diblokir. */
  async bukaPdf(idSiswa: string, q: RaporPdfQueryDto, user: AuthUser): Promise<StreamableFile> {
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;
    const bisaSemua = hasRole(user, [...ROLE_LIHAT_SEMUA], jenjang);
    const adalahWali = hasRole(user, ['WALI_KELAS'], jenjang);
    const adalahOrtu = hasRole(user, ['ORANG_TUA'], jenjang);

    // Tolak sebelum menyentuh data rapor supaya tidak ada beda 404/403 yang membocorkan ada-tidaknya rapor.
    if (!bisaSemua && !adalahWali && !adalahOrtu) {
      if (hasRole(user, ['SISWA'], jenjang)) {
        throw new ForbiddenException('Siswa tidak diizinkan mengunduh rapor resmi; gunakan halaman Transkrip Nilai');
      }
      throw new ForbiddenException('Role Anda tidak diizinkan');
    }
    if (!bisaSemua && !adalahWali && adalahOrtu) {
      await this.siswaMilikUser(idSiswa, user);
    }

    const [row] = await db.$queryRaw<{ status_rapor: StatusRapor; id_rombel: string; nis: string; id_pdf: string | null }[]>`
      SELECT c.status_rapor, c.id_rombel, s.nis,
             (SELECT r.id_storage_object_pdf FROM rapor_intrakurikuler r
              WHERE r.id_siswa = c.id_siswa AND r.id_semester = c.id_semester AND r.id_storage_object_pdf IS NOT NULL LIMIT 1) AS id_pdf
      FROM rapor_catatan c JOIN siswa s ON s.id = c.id_siswa
      WHERE c.id_siswa = ${idSiswa}::uuid AND c.id_semester = ${q.id_semester}::uuid AND s.deleted_at IS NULL`;
    if (!row) throw new NotFoundException('Rapor belum tersedia');

    let aksesLewatOrtu = false;
    if (bisaSemua) {
      // boleh melihat semua rombel
    } else if (adalahWali) {
      const rombel = await db.rombel.findUnique({ where: { id: row.id_rombel }, select: { wali_kelas: { select: { id_user: true } } } });
      if (rombel?.wali_kelas?.id_user !== user.sub) {
        if (adalahOrtu) {
          await this.siswaMilikUser(idSiswa, user);
          aksesLewatOrtu = true;
        } else {
          throw new ForbiddenException('Anda bukan wali kelas rombel ini');
        }
      }
    } else {
      aksesLewatOrtu = true;
    }

    if (aksesLewatOrtu) {
      const sisaSpp = await hitungSisaSppSemester(db, idSiswa, q.id_semester);
      if (sisaSpp > 0) {
        throw new ForbiddenException('Rapor belum dapat dibuka karena SPP semester ini belum lunas. Selesaikan pembayaran di kasir.');
      }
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
      const anak = await db.siswaOrtu.findFirst({
        where: { id_siswa: idSiswa, orang_tua: { id_user: user.sub }, siswa: { deleted_at: null } },
        select: { id: true },
      });
      if (!anak) throw new ForbiddenException('Siswa ini bukan anak Anda');
      return idSiswa;
    }
    throw new ForbiddenException('Role Anda tidak diizinkan');
  }
}
