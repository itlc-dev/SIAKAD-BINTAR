import { Injectable, Logger, NotFoundException, StreamableFile, UnprocessableEntityException } from '@nestjs/common';
import type {
  EksporRaporZipRombelItem, EksporRaporZipSemesterInfo, Jenjang, PratinjauEksporRaporZipResponse, StatusRapor,
} from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import type { AuthUser } from '../../common/guards/access';
import { ZipStreamWriter } from '../../common/zip-stream';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';
import type { EksporRaporZipQueryDto } from './rapor.dto';

interface BarisEksporSql {
  id_rombel: string;
  nama_rombel: string;
  id_siswa: string | null;
  nis: string | null;
  nama_lengkap: string | null;
  nomor_urut: number | null;
  status_rapor: StatusRapor | null;
  id_storage_pdf: string | null;
}

interface DataEkspor {
  jenjang: Jenjang;
  semester: EksporRaporZipSemesterInfo;
  rombelFilter: { id: string; nama_rombel: string } | null;
  baris: BarisEksporSql[];
}

/** Mensterilkan segmen nama berkas/folder di dalam ZIP dari karakter terlarang OS dan traversal. */
export function sanitasiSegmenNama(teks: string, fallback = 'tanpa_nama'): string {
  const bersih = teks
    .normalize('NFC')
    .replace(/[\x00-\x1f<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 80);
  return bersih || fallback;
}

/** Nama arsip unduhan `Rapor_<JENJANG>_<SEMESTER>.zip` (ASCII aman untuk header Content-Disposition). */
export function bangunNamaArsipZip(jenjang: string, semester: EksporRaporZipSemesterInfo, namaRombel?: string | null): string {
  const slug = (s: string) =>
    s
      .replace(/[^A-Za-z0-9-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '');
  const bagSem = slug(`${semester.kode_tahun_ajaran}_${semester.nama}`);
  const bagRombel = namaRombel ? `_${slug(namaRombel)}` : '';
  return `Rapor_${slug(jenjang)}_${bagSem}${bagRombel}.zip`;
}

/** Membuat nama entri unik `<NamaRombel>/<NIS>_<NamaSiswa>.pdf` di dalam arsip ZIP. */
function buatNamaEntriPdf(namaRombel: string, nis: string | null, namaSiswa: string, terpakai: Set<string>): string {
  const folder = sanitasiSegmenNama(namaRombel, 'Rombel');
  const kodeNis = sanitasiSegmenNama(nis ?? 'TANPA_NIS', 'TANPA_NIS');
  const nama = sanitasiSegmenNama(namaSiswa, 'Siswa');
  const dasar = `${folder}/${kodeNis}_${nama}`;
  let kandidat = `${dasar}.pdf`;
  let urut = 2;
  while (terpakai.has(kandidat.toLowerCase())) {
    kandidat = `${dasar}_${urut}.pdf`;
    urut += 1;
  }
  terpakai.add(kandidat.toLowerCase());
  return kandidat;
}

/**
 * Ekspor Rapor ZIP per Jenjang (ADM-53, ADMIN_JENJANG).
 * Menggunakan `ZipStreamWriter` (Method 0 STORE murni Node.js, memori O(1)) untuk mengalirkan berkas PDF rapor
 * berstatus `DISETUJUI` yang objek `storage_objects`-nya sudah `ATTACHED`, ditambah berkas ringkasan `manifest.txt`.
 */
@Injectable()
export class RaporEksporService {
  private readonly log = new Logger(RaporEksporService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  /** `GET /rapor/ekspor-zip/pratinjau?id_semester=&id_rombel=`: ringkasan jumlah siswa siap & belum siap unduh per rombel. */
  async pratinjau(q: EksporRaporZipQueryDto) {
    const data = await this.ambilDataEkspor(q);
    const petaRombel = new Map<string, EksporRaporZipRombelItem>();
    let totalSiswa = 0;
    let siapUnduh = 0;

    for (const b of data.baris) {
      let item = petaRombel.get(b.id_rombel);
      if (!item) {
        item = { id_rombel: b.id_rombel, nama_rombel: b.nama_rombel, total_siswa: 0, siap_unduh: 0, belum_siap: 0 };
        petaRombel.set(b.id_rombel, item);
      }
      if (!b.id_siswa) continue;
      item.total_siswa += 1;
      totalSiswa += 1;
      if (b.id_storage_pdf) {
        item.siap_unduh += 1;
        siapUnduh += 1;
      } else {
        item.belum_siap += 1;
      }
    }

    const hasil: PratinjauEksporRaporZipResponse = {
      semester: data.semester,
      total_siswa: totalSiswa,
      siap_unduh: siapUnduh,
      belum_siap: totalSiswa - siapUnduh,
      per_rombel: [...petaRombel.values()],
    };
    return ok(hasil);
  }

  /**
   * `GET /rapor/ekspor-zip?id_semester=&id_rombel=`: mengalirkan `application/zip` berisi PDF rapor siap unduh
   * (`<NamaRombel>/<NIS>_<NamaSiswa>.pdf`) dan `manifest.txt`. Mengembalikan 422 bila belum ada satu pun PDF siap.
   */
  async eksporZip(q: EksporRaporZipQueryDto, user: AuthUser): Promise<StreamableFile> {
    const data = await this.ambilDataEkspor(q);
    const siswa = data.baris.filter((b): b is BarisEksporSql & { id_siswa: string; nama_lengkap: string } => b.id_siswa !== null && b.nama_lengkap !== null);
    const siap = siswa.filter((s) => s.id_storage_pdf !== null);
    if (siap.length === 0) {
      throw new UnprocessableEntityException('Belum ada PDF rapor yang siap diunduh untuk pilihan ini');
    }

    // Pastikan penyimpanan berkas aktif sebelum memulai aliran respons HTTP (melempar 503 bila belum dikonfigurasi).
    this.storage.bucketAktif();

    void this.audit.catat({
      id_user: user.sub,
      aksi: 'EKSPOR_RAPOR_ZIP',
      modul: 'rapor',
      data_sesudah: {
        jenjang: data.jenjang,
        id_semester: data.semester.id,
        id_rombel: data.rombelFilter?.id ?? null,
        total_siswa: siswa.length,
        siap_unduh: siap.length,
      },
    }).catch((err: Error) => this.log.warn(`Gagal mencatat audit ekspor rapor ZIP: ${err.message}`));

    const zip = new ZipStreamWriter();
    const namaArsip = bangunNamaArsipZip(data.jenjang, data.semester, data.rombelFilter?.nama_rombel);

    // Alirkan secara asinkron sembari NestJS langsung memasang header & mem-pipe stream ke respons HTTP.
    void this.alirkanIsiZip(zip, data, siswa);

    return new StreamableFile(zip.stream, {
      type: 'application/zip',
      disposition: `attachment; filename="${namaArsip}"`,
    });
  }

  private async alirkanIsiZip(
    zip: ZipStreamWriter,
    data: DataEkspor,
    siswa: (BarisEksporSql & { id_siswa: string; nama_lengkap: string })[],
  ): Promise<void> {
    const diekspor: string[] = [];
    const dilewati: string[] = [];
    const terpakai = new Set<string>();

    try {
      for (const s of siswa) {
        if (zip.stream.destroyed) return;
        if (!s.id_storage_pdf) {
          const alasan = s.status_rapor === 'DISETUJUI'
            ? 'PDF rapor masih diproses'
            : `Rapor belum disetujui (status: ${s.status_rapor ?? 'DRAFT'})`;
          dilewati.push(`- [${s.nama_rombel}] ${s.nis ?? '-'} - ${s.nama_lengkap} (${alasan})`);
          continue;
        }
        const namaEntri = buatNamaEntriPdf(s.nama_rombel, s.nis, s.nama_lengkap, terpakai);
        try {
          const berkas = await this.storage.buka(s.id_storage_pdf);
          await zip.addStream(namaEntri, berkas.stream);
          diekspor.push(`- ${namaEntri}`);
        } catch (err) {
          if (zip.stream.destroyed) return;
          this.log.warn(`Melewati PDF rapor siswa ${s.id_siswa} (storage ${s.id_storage_pdf}): ${(err as Error).message}`);
          dilewati.push(`- [${s.nama_rombel}] ${s.nis ?? '-'} - ${s.nama_lengkap} (Berkas PDF tidak tersedia di penyimpanan)`);
        }
      }

      if (zip.stream.destroyed) return;
      const waktuWib = new Date().toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'medium', timeZone: 'Asia/Jakarta' });
      const manifest = [
        'MANIFEST EKSPOR RAPOR PDF',
        '============================================================',
        `Jenjang         : ${data.jenjang}`,
        `Semester        : ${data.semester.nama} (${data.semester.nama_tahun_ajaran})`,
        `Filter Rombel   : ${data.rombelFilter ? data.rombelFilter.nama_rombel : 'Semua Rombel'}`,
        `Waktu Ekspor    : ${waktuWib} WIB`,
        `Total Siswa     : ${siswa.length}`,
        `Berhasil Ekspor : ${diekspor.length}`,
        `Dilewati        : ${dilewati.length}`,
        '',
        '[DIEKSPOR]',
        ...(diekspor.length > 0 ? diekspor : ['(Tidak ada berkas)']),
        '',
        '[DILEWATI]',
        ...(dilewati.length > 0 ? dilewati : ['(Semua siswa pada cakupan ini berhasil diekspor)']),
        '',
      ].join('\n');

      await zip.addBuffer('manifest.txt', manifest);
      await zip.finalize();
    } catch (err) {
      if (!zip.stream.destroyed) {
        this.log.error(`Gagal mengalirkan arsip ZIP rapor: ${(err as Error).message}`);
        zip.abort(err instanceof Error ? err : new Error(String(err)));
      }
    }
  }

  private async ambilDataEkspor(q: EksporRaporZipQueryDto): Promise<DataEkspor> {
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;

    const sem = q.id_semester
      ? await db.semester.findUnique({
          where: { id: q.id_semester },
          select: { id: true, nama: true, semester_ke: true, tahun_ajaran: { select: { kode: true, nama: true } } },
        })
      : await db.semester.findFirst({
          where: { is_active: true },
          select: { id: true, nama: true, semester_ke: true, tahun_ajaran: { select: { kode: true, nama: true } } },
        });
    if (!sem) throw new NotFoundException(q.id_semester ? 'Semester tidak ditemukan' : 'Belum ada semester aktif');

    let rombelFilter: { id: string; nama_rombel: string } | null = null;
    if (q.id_rombel) {
      rombelFilter = await db.rombel.findFirst({
        where: { id: q.id_rombel, id_semester: sem.id },
        select: { id: true, nama_rombel: true },
      });
      if (!rombelFilter) throw new NotFoundException('Rombel tidak ditemukan pada semester ini');
    }

    const idRombel = q.id_rombel ?? null;
    // Deduplikasi penempatan per siswa di semester tersebut; hanya PDF berstatus ATTACHED pada rapor DISETUJUI yang siap unduh.
    const baris = await db.$queryRaw<BarisEksporSql[]>`
      WITH penempatan_sem AS (
        SELECT DISTINCT ON (ps.id_siswa)
               ps.id_siswa,
               COALESCE(c.id_rombel, ps.id_rombel) AS id_rombel,
               ps.nomor_urut,
               COALESCE(c.status_rapor, 'DRAFT') AS status_rapor
        FROM penempatan_siswa ps
        JOIN rombel ro ON ro.id = ps.id_rombel AND ro.id_semester = ${sem.id}::uuid
        JOIN siswa s ON s.id = ps.id_siswa AND s.deleted_at IS NULL
        LEFT JOIN rapor_catatan c ON c.id_siswa = ps.id_siswa AND c.id_semester = ro.id_semester
        ORDER BY ps.id_siswa, (c.id_rombel = ps.id_rombel) DESC NULLS LAST,
                 (ps.status = 'AKTIF') DESC, (ps.status = 'SELESAI') DESC, ps.created_at DESC
      )
      SELECT ro.id AS id_rombel,
             ro.nama_rombel,
             s.id AS id_siswa,
             s.nis,
             s.nama_lengkap,
             p.nomor_urut,
             p.status_rapor,
             pdf.id_storage AS id_storage_pdf
      FROM rombel ro
      LEFT JOIN penempatan_sem p ON p.id_rombel = ro.id
      LEFT JOIN siswa s ON s.id = p.id_siswa
      LEFT JOIN LATERAL (
        SELECT r.id_storage_object_pdf AS id_storage
        FROM rapor_intrakurikuler r
        JOIN schema_yayasan.storage_objects so ON so.id = r.id_storage_object_pdf AND so.status_berkas = 'ATTACHED'
        WHERE r.id_siswa = p.id_siswa AND r.id_semester = ro.id_semester AND r.id_storage_object_pdf IS NOT NULL
        LIMIT 1
      ) pdf ON p.id_siswa IS NOT NULL AND p.status_rapor = 'DISETUJUI'
      WHERE ro.id_semester = ${sem.id}::uuid
        AND (${idRombel}::uuid IS NULL OR ro.id = ${idRombel}::uuid)
      ORDER BY ro.nama_rombel, p.nomor_urut NULLS LAST, s.nama_lengkap`;

    return {
      jenjang,
      semester: {
        id: sem.id,
        nama: sem.nama,
        semester_ke: sem.semester_ke,
        kode_tahun_ajaran: sem.tahun_ajaran.kode,
        nama_tahun_ajaran: sem.tahun_ajaran.nama,
      },
      rombelFilter,
      baris,
    };
  }
}
