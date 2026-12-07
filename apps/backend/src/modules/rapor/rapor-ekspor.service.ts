import { ConflictException, Injectable, Logger, NotFoundException, Optional, StreamableFile, UnprocessableEntityException } from '@nestjs/common';
import type { RingkasanEksporRapor, RingkasanEksporRaporRombel } from '@siakad/shared-types';
import { PassThrough } from 'node:stream';
import { ok } from '../../common/api-result';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';
import type { EksporRaporQueryDto } from './rapor.dto';
import { ZipStreamWriter } from './zip-stream';

interface BarisKandidat {
  id_siswa: string;
  nisn: string | null;
  nis: string;
  nama_lengkap: string;
  id_rombel: string;
  nama_kelas: string;
  tingkat: string | null;
  nama_rombel: string;
  nomor_urut: number | null;
  status_rapor: string;
  is_locked: boolean;
  id_storage_object_pdf: string | null;
}

interface DataEkspor {
  jenjang: string;
  id_semester: string;
  kode_tahun_ajaran: string;
  nama_tahun_ajaran: string;
  nama_semester: string;
  id_rombel: string | null;
  nama_rombel: string | null;
  items: (BarisKandidat & {
    status_ekspor: 'SIAP' | 'DIPROSES' | 'BELUM_FINAL';
    sha256: string | null;
    ukuran: number | null;
  })[];
  ringkasan: RingkasanEksporRapor;
}

/**
 * Membersihkan satu segmen nama folder/berkas agar aman di Linux/Windows/macOS dan bebas path traversal (`..`, `/`, `\`).
 */
export function sanitasiSegmenNama(teks: string, maks = 80): string {
  let tanpaKontrol = '';
  for (let i = 0; i < teks.length; i++) {
    tanpaKontrol += teks.charCodeAt(i) < 32 ? ' ' : teks[i]!;
  }
  const bersih = tanpaKontrol
    .replace(/[/\\:*?"<>|]/g, ' ')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return (bersih || 'tanpa-nama').slice(0, maks).trim() || 'tanpa-nama';
}

/** Escape RFC 4180 + netralisasi formula CSV (=, +, -, @) supaya aman dibuka di Excel. */
export function selCsv(nilai: string | number | null | undefined): string {
  const mentah = nilai === null || nilai === undefined ? '' : String(nilai);
  const aman = /^[=+\-@]/.test(mentah) ? `'${mentah}` : mentah;
  return /[",\r\n]/.test(aman) ? `"${aman.replace(/"/g, '""')}"` : aman;
}

/**
 * Layanan Ekspor Rapor ZIP per jenjang (Gelombang 1 N4 / F5-16 / USL-020 / ADM-53):
 * - Hanya rapor berstatus final (DISETUJUI, terkunci, PDF ATTACHED).
 * - ZIP dialirkan langsung dari disk (tanpa berkas sementara, metode STORE tanpa kompresi ulang).
 * - Maksimum 1 ekspor serentak per proses backend untuk menjaga RAM bersama Postgres dan Redis.
 * - Setiap ekspor dicatat ke `audit_log`.
 */
@Injectable()
export class RaporEksporService {
  private readonly log = new Logger(RaporEksporService.name);
  private sedangEkspor = false;

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly storage: StorageService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  /** Pratinjau jumlah rapor siap/diproses/belum final & estimasi ukuran sebelum unduh ZIP. */
  async ringkasan(q: EksporRaporQueryDto) {
    const data = await this.muatData(q);
    return ok(data.ringkasan);
  }

  /**
   * Mengalirkan ZIP rapor PDF final (`USL-020`):
   *   `<JENJANG>_<TA>_<Semester>/`
   *     ├── `_MANIFEST.csv`
   *     ├── `_RINGKASAN.txt`
   *     └── `<kelas>/<rombel>/<NISN>_<nama>.pdf`
   */
  async eksporZip(q: EksporRaporQueryDto, aktor: Aktor): Promise<StreamableFile> {
    if (this.sedangEkspor) {
      throw new ConflictException('Ekspor rapor ZIP lain sedang berjalan. Coba lagi beberapa saat lagi');
    }
    this.sedangEkspor = true;
    try {
      const data = await this.muatData(q);
      const siap = data.items.filter((i) => i.status_ekspor === 'SIAP' && i.id_storage_object_pdf);
      if (siap.length === 0) {
        this.sedangEkspor = false;
        throw new UnprocessableEntityException('Belum ada rapor PDF final yang siap diekspor untuk pilihan ini');
      }

      const [pengekspor] = await this.tenant.yayasan.user.findMany({
        where: { id: aktor.id },
        select: { nama_lengkap: true, username: true },
        take: 1,
      });
      const namaPengekspor = pengekspor ? `${pengekspor.nama_lengkap} (${pengekspor.username})` : aktor.id;

      const rootFolder = sanitasiSegmenNama(
        `${data.jenjang}_${data.kode_tahun_ajaran.replace(/\//g, '-')}_${data.nama_semester.replace(/\s+/g, '-')}`,
        100,
      );
      const sufiksRombel = data.nama_rombel ? `_${sanitasiSegmenNama(data.nama_rombel, 40).replace(/\s+/g, '-')}` : '';
      const namaFileZip = `${rootFolder}${sufiksRombel}.zip`;

      // Tentukan jalur berkas unik per siswa sebelum menulis _MANIFEST.csv supaya daftar berkas identik dengan isi ZIP.
      const terpakai = new Set<string>();
      const berkasRencana = data.items.map((item) => {
        if (item.status_ekspor !== 'SIAP') return { item, jalurRelatif: '' };
        const segKelas = sanitasiSegmenNama(item.nama_kelas, 50);
        const segRombel = sanitasiSegmenNama(item.nama_rombel, 50);
        const kunciId = sanitasiSegmenNama(item.nisn || item.nis, 25);
        const segNama = sanitasiSegmenNama(item.nama_lengkap, 70);
        const dasar = `${segKelas}/${segRombel}/${kunciId}_${segNama}`;
        let jalur = `${dasar}.pdf`;
        let urut = 2;
        while (terpakai.has(jalur.toLowerCase())) {
          jalur = `${dasar}_${urut}.pdf`;
          urut += 1;
        }
        terpakai.add(jalur.toLowerCase());
        return { item, jalurRelatif: jalur };
      });

      const manifestCsv = this.bangunManifest(berkasRencana);
      const ringkasanTxt = this.bangunRingkasan(data, namaPengekspor);

      const out = new PassThrough();
      let sudahLepas = false;
      const lepas = () => {
        if (!sudahLepas) {
          sudahLepas = true;
          this.sedangEkspor = false;
        }
      };
      out.once('close', lepas);

      const siapDenganJalur = berkasRencana.filter((b) => b.jalurRelatif !== '');
      const auditMeta = {
        jenjang: data.jenjang,
        id_semester: data.id_semester,
        id_rombel: data.id_rombel,
        jumlah_berkas: siapDenganJalur.length,
        belum_final: data.ringkasan.total_belum_final + data.ringkasan.total_diproses,
      };

      void (async () => {
        const zip = new ZipStreamWriter(out);
        try {
          await zip.tambahBuffer(`${rootFolder}/_MANIFEST.csv`, Buffer.from(manifestCsv, 'utf8'));
          await zip.tambahBuffer(`${rootFolder}/_RINGKASAN.txt`, Buffer.from(ringkasanTxt, 'utf8'));
          for (const { item, jalurRelatif } of siapDenganJalur) {
            const b = await this.storage.buka(item.id_storage_object_pdf!);
            await zip.tambahStream(`${rootFolder}/${jalurRelatif}`, b.stream);
          }
          await zip.selesai();
          await this.catatAudit(aktor, auditMeta);
        } catch (err) {
          this.log.error(`Gagal mengalirkan ekspor rapor ZIP (${data.jenjang}/${data.id_semester}): ${(err as Error).message}`);
          if (!out.destroyed) out.destroy(err as Error);
        } finally {
          lepas();
        }
      })();

      return new StreamableFile(out, {
        type: 'application/zip',
        disposition: `attachment; filename="${namaFileZip}"`,
      });
    } catch (err) {
      this.sedangEkspor = false;
      throw err;
    }
  }

  private async muatData(q: EksporRaporQueryDto): Promise<DataEkspor> {
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;

    const sem = await db.semester.findUnique({
      where: { id: q.id_semester },
      select: { id: true, nama: true, tahun_ajaran: { select: { kode: true, nama: true } } },
    });
    if (!sem) throw new NotFoundException('Semester tidak ditemukan');

    let namaRombelFilter: string | null = null;
    if (q.id_rombel) {
      const ro = await db.rombel.findUnique({ where: { id: q.id_rombel }, select: { id: true, id_semester: true, nama_rombel: true } });
      if (!ro) throw new NotFoundException('Rombel tidak ditemukan');
      if (ro.id_semester !== q.id_semester) {
        throw new UnprocessableEntityException('Rombel tidak termasuk dalam semester yang dipilih');
      }
      namaRombelFilter = ro.nama_rombel;
    }

    const kandidat = await db.$queryRaw<BarisKandidat[]>`
      SELECT ps.id_siswa, sw.nisn, sw.nis, sw.nama_lengkap,
             ro.id AS id_rombel, kl.nama_kelas, kl.tingkat, ro.nama_rombel, ps.nomor_urut,
             COALESCE(rc.status_rapor, 'DRAFT') AS status_rapor,
             COALESCE(rc.is_locked, false) AS is_locked,
             (SELECT ri.id_storage_object_pdf
              FROM rapor_intrakurikuler ri
              WHERE ri.id_siswa = ps.id_siswa
                AND ri.id_semester = ro.id_semester
                AND ri.id_storage_object_pdf IS NOT NULL
              ORDER BY ri.updated_at DESC
              LIMIT 1) AS id_storage_object_pdf
      FROM penempatan_siswa ps
      JOIN siswa sw ON sw.id = ps.id_siswa AND sw.deleted_at IS NULL
      JOIN rombel ro ON ro.id = ps.id_rombel
      JOIN kelas kl ON kl.id = ro.id_kelas
      LEFT JOIN rapor_catatan rc ON rc.id_siswa = ps.id_siswa AND rc.id_semester = ro.id_semester
      WHERE ro.id_semester = ${q.id_semester}::uuid
        AND ps.status IN ('AKTIF', 'SELESAI')
        AND (${q.id_rombel ?? null}::uuid IS NULL OR ro.id = ${q.id_rombel ?? null}::uuid)
      ORDER BY kl.tingkat::int NULLS LAST, kl.nama_kelas, ro.nama_rombel, ps.nomor_urut NULLS LAST, sw.nama_lengkap`;

    const idPdf = [...new Set(kandidat.map((k) => k.id_storage_object_pdf).filter((x): x is string => Boolean(x)))];
    const petaStorage = new Map<string, { status_berkas: string; sha256_hash: string | null; size_bytes: number | null }>();
    if (idPdf.length > 0) {
      const objs = await this.tenant.yayasan.storageObject.findMany({
        where: { id: { in: idPdf } },
        select: { id: true, status_berkas: true, sha256_hash: true, size_bytes: true },
      });
      for (const o of objs) {
        petaStorage.set(o.id, {
          status_berkas: o.status_berkas,
          sha256_hash: o.sha256_hash,
          size_bytes: o.size_bytes === null ? null : Number(o.size_bytes),
        });
      }
    }

    let totalSiap = 0;
    let totalDiproses = 0;
    let totalBelumFinal = 0;
    let estimasiBytes = 0;
    const petaRombel = new Map<string, RingkasanEksporRaporRombel>();

    const items = kandidat.map((k) => {
      const st = k.id_storage_object_pdf ? petaStorage.get(k.id_storage_object_pdf) : undefined;
      let status_ekspor: 'SIAP' | 'DIPROSES' | 'BELUM_FINAL';
      if (k.status_rapor === 'DISETUJUI' && k.is_locked && st?.status_berkas === 'ATTACHED') {
        status_ekspor = 'SIAP';
        totalSiap += 1;
        estimasiBytes += st.size_bytes ?? 0;
      } else if (k.status_rapor === 'DISETUJUI') {
        status_ekspor = 'DIPROSES';
        totalDiproses += 1;
      } else {
        status_ekspor = 'BELUM_FINAL';
        totalBelumFinal += 1;
      }

      const r = petaRombel.get(k.id_rombel) ?? {
        id_rombel: k.id_rombel,
        nama_kelas: k.nama_kelas,
        nama_rombel: k.nama_rombel,
        total_siswa: 0,
        siap: 0,
        diproses: 0,
        belum_final: 0,
      };
      r.total_siswa += 1;
      if (status_ekspor === 'SIAP') r.siap += 1;
      else if (status_ekspor === 'DIPROSES') r.diproses += 1;
      else r.belum_final += 1;
      petaRombel.set(k.id_rombel, r);

      return {
        ...k,
        status_ekspor,
        sha256: st?.sha256_hash ?? null,
        ukuran: st?.size_bytes ?? null,
      };
    });

    return {
      jenjang,
      id_semester: sem.id,
      kode_tahun_ajaran: sem.tahun_ajaran.kode,
      nama_tahun_ajaran: sem.tahun_ajaran.nama,
      nama_semester: sem.nama,
      id_rombel: q.id_rombel ?? null,
      nama_rombel: namaRombelFilter,
      items,
      ringkasan: {
        jenjang,
        id_semester: sem.id,
        kode_tahun_ajaran: sem.tahun_ajaran.kode,
        nama_tahun_ajaran: sem.tahun_ajaran.nama,
        nama_semester: sem.nama,
        id_rombel: q.id_rombel ?? null,
        nama_rombel: namaRombelFilter,
        total_siswa: items.length,
        total_siap: totalSiap,
        total_diproses: totalDiproses,
        total_belum_final: totalBelumFinal,
        estimasi_ukuran_bytes: estimasiBytes,
        rombel: [...petaRombel.values()],
      },
    };
  }

  private bangunManifest(baris: { item: DataEkspor['items'][number]; jalurRelatif: string }[]): string {
    const header = ['NISN', 'Nama', 'Kelas', 'Rombel', 'Nama Berkas', 'SHA-256', 'Ukuran (Byte)', 'Status'];
    const lines = [header.join(',')];
    for (const { item, jalurRelatif } of baris) {
      lines.push(
        [
          selCsv(item.nisn ?? item.nis),
          selCsv(item.nama_lengkap),
          selCsv(item.nama_kelas),
          selCsv(item.nama_rombel),
          selCsv(jalurRelatif),
          selCsv(item.status_ekspor === 'SIAP' ? item.sha256 : ''),
          selCsv(item.status_ekspor === 'SIAP' ? item.ukuran : ''),
          selCsv(item.status_ekspor),
        ].join(','),
      );
    }
    return `${lines.join('\r\n')}\r\n`;
  }

  private bangunRingkasan(data: DataEkspor, pengekspor: string): string {
    const waktuWib = new Date(Date.now() + 7 * 3_600_000).toISOString().replace('T', ' ').slice(0, 19);
    const tanpaPdf = data.ringkasan.rombel.filter((r) => r.siap === 0).map((r) => `${r.nama_kelas} / ${r.nama_rombel}`);
    const sebagian = data.ringkasan.rombel
      .filter((r) => r.siap > 0 && r.siap < r.total_siswa)
      .map((r) => `${r.nama_kelas} / ${r.nama_rombel} (${r.siap}/${r.total_siswa} siap)`);

    const baris = [
      'EKSPOR RAPOR PDF — SIAKAD YAYASAN PENDIDIKAN BINA TARUNA JAYA',
      '==============================================================',
      `Unit Jenjang      : ${data.jenjang}`,
      `Tahun Ajaran      : ${data.nama_tahun_ajaran} (${data.kode_tahun_ajaran})`,
      `Semester          : ${data.nama_semester}`,
      `Filter Rombel     : ${data.nama_rombel ?? 'Semua rombel'}`,
      `Tanggal Ekspor    : ${waktuWib} WIB`,
      `Pengekspor        : ${pengekspor}`,
      '',
      `Total Siswa       : ${data.ringkasan.total_siswa}`,
      `Berkas PDF Final  : ${data.ringkasan.total_siap}`,
      `PDF Sedang Proses : ${data.ringkasan.total_diproses}`,
      `Rapor Belum Final : ${data.ringkasan.total_belum_final}`,
      '',
      `Rombel Tanpa PDF (${tanpaPdf.length}):`,
      ...(tanpaPdf.length ? tanpaPdf.map((x) => `  - ${x}`) : ['  (tidak ada)']),
      '',
      `Rombel Belum Lengkap (${sebagian.length}):`,
      ...(sebagian.length ? sebagian.map((x) => `  - ${x}`) : ['  (tidak ada)']),
      '',
      'Catatan: Rapor yang belum disetujui atau PDF-nya masih diproses tidak disertakan di dalam ZIP dan tercatat di _MANIFEST.csv.',
    ];
    return `${baris.join('\r\n')}\r\n`;
  }

  private async catatAudit(
    aktor: Aktor,
    meta: { jenjang: string; id_semester: string; id_rombel: string | null; jumlah_berkas: number; belum_final: number },
  ): Promise<void> {
    if (!this.audit) return;
    try {
      await this.audit.catat({
        id_user: aktor.id,
        aksi: 'EKSPOR_RAPOR_ZIP',
        modul: 'rapor',
        tabel_target: 'rapor_catatan',
        id_record_target: meta.id_semester,
        data_sesudah: meta,
      });
    } catch (err) {
      this.log.error(`Gagal mencatat audit EKSPOR_RAPOR_ZIP: ${(err as Error).message}`);
    }
  }
}
