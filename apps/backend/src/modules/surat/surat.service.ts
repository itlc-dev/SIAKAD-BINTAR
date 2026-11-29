import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  StreamableFile,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  JenisSurat,
  Jenjang,
  StatusPdfSurat,
  StatusSurat,
  SuratDigitalDetail,
  SuratDigitalItem,
  TemplateSuratItem,
} from '@siakad/shared-types';
import QRCode from 'qrcode';
import { randomUUID } from 'node:crypto';
import { ok, paged } from '../../common/api-result';
import { hasRole, type AuthUser } from '../../common/guards/access';
import { bacaRahasiaTtd, signTtd, tautanHalamanVerifikasi, tautanVerifikasi } from '../../common/ttd.util';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { QueueService } from '../queue/queue.service';
import { StorageService } from '../storage/storage.service';
import type {
  CreateSuratDto,
  CreateTemplateSuratDto,
  ListSuratQueryDto,
  ListSuratSayaQueryDto,
  ListTemplateSuratQueryDto,
  UpdateSuratDto,
  UpdateTemplateSuratDto,
} from './surat.dto';
import { bangunHtmlPdfSurat, ekstrakPlaceholder, renderKontenSurat, sanitasiHtmlSurat } from './surat-html';

type BarisTemplate = Prisma.TemplateSuratGetPayload<object>;
type BarisSuratLengkap = Prisma.SuratDigitalGetPayload<{
  include: {
    template: { select: { kode_template: true; nama_template: true } };
    siswa: { select: { nama_lengkap: true; nis: true; nisn: true } };
    penanda_tangan: { select: { nama_lengkap: true; nip: true } };
  };
}>;

const ROLE_STAF_SURAT = ['SUPER_ADMIN', 'ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH'] as const;
const BULAN_ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'] as const;
const KODE_JENIS_NOMOR: Record<string, string> = {
  KETERANGAN_AKTIF: 'SKA',
  MUTASI: 'SKM',
  BERKELAKUAN_BAIK: 'SKB',
  UNDANGAN: 'UND',
  LAINNYA: 'SRT',
};
const MAKS_FIELD_ISIAN = 50;
const MAKS_PANJANG_NILAI_ISIAN = 2000;
const POLA_KUNCI_ISIAN = /^[a-zA-Z0-9_]{1,50}$/;

function statusPdfSurat(statusSurat: string, idStoragePdf: string | null): StatusPdfSurat {
  if (statusSurat !== 'DITANDATANGANI') return 'BELUM_SIAP';
  return idStoragePdf ? 'SIAP' : 'DIPROSES';
}

function formatTanggalWib(d: Date): string {
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
}

function bacaStringArray(json: Prisma.JsonValue): string[] {
  if (!Array.isArray(json)) return [];
  return json.filter((x): x is string => typeof x === 'string');
}

function bacaRecordString(json: Prisma.JsonValue): Record<string, string> {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(json)) {
    if (typeof v === 'string') out[k] = v;
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = String(v);
  }
  return out;
}

/** Validasi & normalisasi `data_isian` klien menjadi peta `Record<string, string>` aman. */
export function normalisasiDataIsian(mentah: Record<string, unknown> | undefined): Record<string, string> {
  if (!mentah) return {};
  const entri = Object.entries(mentah);
  if (entri.length > MAKS_FIELD_ISIAN) {
    throw new BadRequestException([{ field: 'data_isian', message: `data_isian maksimal ${MAKS_FIELD_ISIAN} field` }]);
  }
  const hasil: Record<string, string> = {};
  for (const [kunci, nilai] of entri) {
    if (!POLA_KUNCI_ISIAN.test(kunci)) {
      throw new BadRequestException([{ field: 'data_isian', message: `Nama field "${kunci}" tidak valid` }]);
    }
    if (nilai === null || nilai === undefined) {
      hasil[kunci] = '';
      continue;
    }
    if (typeof nilai !== 'string' && typeof nilai !== 'number' && typeof nilai !== 'boolean') {
      throw new BadRequestException([{ field: 'data_isian', message: `Nilai field "${kunci}" harus berupa teks` }]);
    }
    const teks = String(nilai).trim();
    if (teks.length > MAKS_PANJANG_NILAI_ISIAN) {
      throw new BadRequestException([{ field: 'data_isian', message: `Nilai field "${kunci}" melebihi ${MAKS_PANJANG_NILAI_ISIAN} karakter` }]);
    }
    hasil[kunci] = teks;
  }
  return hasil;
}

function keTemplate(t: BarisTemplate): TemplateSuratItem {
  return {
    id: t.id,
    kode_template: t.kode_template,
    nama_template: t.nama_template,
    jenis_surat: t.jenis_surat as JenisSurat,
    template_html: t.template_html,
    placeholder_fields: bacaStringArray(t.placeholder_fields),
    is_active: t.is_active,
    created_at: t.created_at.toISOString(),
    updated_at: t.updated_at.toISOString(),
  };
}

function keSuratItem(s: BarisSuratLengkap): SuratDigitalItem {
  return {
    id: s.id,
    id_template: s.id_template,
    kode_template: s.template.kode_template,
    nama_template: s.template.nama_template,
    no_surat: s.no_surat,
    id_siswa: s.id_siswa,
    nama_siswa: s.siswa?.nama_lengkap ?? null,
    nis: s.siswa?.nis ?? null,
    nisn: s.siswa?.nisn ?? null,
    jenis_surat: s.jenis_surat as JenisSurat,
    status_surat: s.status_surat as StatusSurat,
    id_penanda_tangan: s.id_penanda_tangan,
    nama_penanda_tangan: s.penanda_tangan?.nama_lengkap ?? null,
    is_locked: s.is_locked,
    signed_at: s.signed_at ? s.signed_at.toISOString() : null,
    status_pdf: statusPdfSurat(s.status_surat, s.id_storage_object_pdf),
    id_storage_object_pdf: s.id_storage_object_pdf,
    created_at: s.created_at.toISOString(),
    updated_at: s.updated_at.toISOString(),
  };
}

function keSuratDetail(s: BarisSuratLengkap): SuratDigitalDetail {
  return {
    ...keSuratItem(s),
    data_isian: bacaRecordString(s.data_isian),
    konten_final: s.konten_final,
    barcode_ttd: s.barcode_ttd,
    sha256_hash: s.sha256_hash,
  };
}

const INCLUDE_SURAT = {
  template: { select: { kode_template: true, nama_template: true } },
  siswa: { select: { nama_lengkap: true, nis: true, nisn: true } },
  penanda_tangan: { select: { nama_lengkap: true, nip: true } },
} as const;

/**
 * Layanan Modul Surat Digital (F5-03 / N7 / R6; layar ADM-27, ADM-28, ADM-29, SO-08).
 * - Template HTML disanitasi server sebelum disimpan & sebelum dirender (`surat-html.ts`).
 * - Alur status ketat: `DRAFT` → `DIAJUKAN` (penerbitan nomor urut ber-advisory lock) → `DITANDATANGANI` (terkunci + job PDF QR).
 */
@Injectable()
export class SuratService {
  private readonly log = new Logger(SuratService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
  ) {}

  // ─── Template Surat (ADM-27) ─────────────────────────────────────

  async daftarTemplate(q: ListTemplateSuratQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.TemplateSuratWhereInput = {
      ...(q.jenis_surat ? { jenis_surat: q.jenis_surat } : {}),
      ...(q.is_active !== undefined ? { is_active: q.is_active } : {}),
      ...(q.q
        ? { OR: [{ nama_template: { contains: q.q, mode: 'insensitive' } }, { kode_template: { contains: q.q, mode: 'insensitive' } }] }
        : {}),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.templateSurat.findMany({
        where,
        orderBy: [{ is_active: 'desc' }, { nama_template: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.templateSurat.count({ where }),
    ]);
    return paged(rows.map(keTemplate), page, limit, total);
  }

  async detailTemplate(id: string) {
    const row = await this.tenant.db.templateSurat.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Template surat tidak ditemukan');
    return ok(keTemplate(row));
  }

  async buatTemplate(dto: CreateTemplateSuratDto, aktor: Aktor) {
    const htmlBersih = sanitasiHtmlSurat(dto.template_html);
    if (htmlBersih.length < 10) {
      throw new BadRequestException([{ field: 'template_html', message: 'Isi HTML template setelah sanitasi terlalu pendek' }]);
    }
    const placeholders = dto.placeholder_fields ?? ekstrakPlaceholder(htmlBersih);
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const ada = await tx.templateSurat.findUnique({ where: { kode_template: dto.kode_template }, select: { id: true } });
      if (ada) throw new ConflictException(`Kode template "${dto.kode_template}" sudah digunakan`);
      return tx.templateSurat.create({
        data: {
          kode_template: dto.kode_template,
          nama_template: dto.nama_template,
          jenis_surat: dto.jenis_surat,
          template_html: htmlBersih,
          placeholder_fields: placeholders,
          is_active: dto.is_active ?? true,
        },
      });
    });
    return ok(keTemplate(row), 'Template surat dibuat');
  }

  async ubahTemplate(id: string, dto: UpdateTemplateSuratDto, aktor: Aktor) {
    const data: Prisma.TemplateSuratUncheckedUpdateInput = {};
    if (dto.nama_template !== undefined) data.nama_template = dto.nama_template;
    if (dto.jenis_surat !== undefined) data.jenis_surat = dto.jenis_surat;
    if (dto.template_html !== undefined) {
      const htmlBersih = sanitasiHtmlSurat(dto.template_html);
      if (htmlBersih.length < 10) {
        throw new BadRequestException([{ field: 'template_html', message: 'Isi HTML template setelah sanitasi terlalu pendek' }]);
      }
      data.template_html = htmlBersih;
    }
    if (dto.placeholder_fields !== undefined) data.placeholder_fields = dto.placeholder_fields;
    if (dto.is_active !== undefined) data.is_active = dto.is_active;
    if (Object.keys(data).length === 0) throw new BadRequestException('Tidak ada field yang diubah');

    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const ada = await tx.templateSurat.findUnique({ where: { id }, select: { id: true } });
      if (!ada) throw new NotFoundException('Template surat tidak ditemukan');
      return tx.templateSurat.update({ where: { id }, data });
    });
    return ok(keTemplate(row), 'Template surat diperbarui');
  }

  // ─── Daftar & Detail Surat (ADM-28, ADM-29, SO-08) ───────────────

  async daftar(q: ListSuratQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.SuratDigitalWhereInput = {
      ...(q.status ? { status_surat: q.status } : {}),
      ...(q.jenis_surat ? { jenis_surat: q.jenis_surat } : {}),
      ...(q.id_siswa ? { id_siswa: q.id_siswa } : {}),
      ...(q.q
        ? {
            OR: [
              { no_surat: { contains: q.q, mode: 'insensitive' } },
              { siswa: { nama_lengkap: { contains: q.q, mode: 'insensitive' } } },
              { template: { nama_template: { contains: q.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.suratDigital.findMany({
        where,
        include: INCLUDE_SURAT,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.suratDigital.count({ where }),
    ]);
    return paged(rows.map(keSuratItem), page, limit, total);
  }

  /** `GET /surat/saya` (SO-08): hanya surat `DITANDATANGANI` milik siswa / anak terpilih. */
  async saya(q: ListSuratSayaQueryDto, user: AuthUser) {
    const idSiswa = await this.siswaMilikUser(q.id_siswa, user);
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.SuratDigitalWhereInput = { id_siswa: idSiswa, status_surat: 'DITANDATANGANI' };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.suratDigital.findMany({
        where,
        include: INCLUDE_SURAT,
        orderBy: [{ signed_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.suratDigital.count({ where }),
    ]);
    return paged(rows.map(keSuratItem), page, limit, total);
  }

  async detail(id: string, user: AuthUser) {
    const jenjang = this.tenant.jenjang;
    const row = await this.tenant.db.suratDigital.findUnique({ where: { id }, include: INCLUDE_SURAT });
    if (!row) throw new NotFoundException('Surat tidak ditemukan');

    if (!hasRole(user, [...ROLE_STAF_SURAT], jenjang)) {
      if (row.status_surat !== 'DITANDATANGANI' || !row.id_siswa) {
        throw new ForbiddenException('Anda tidak berhak melihat surat ini');
      }
      await this.siswaMilikUser(row.id_siswa, user);
    }
    return ok(keSuratDetail(row));
  }

  // ─── Buat, Ubah, Ajukan, Tanda Tangan & PDF ──────────────────────

  async buat(dto: CreateSuratDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const isian = normalisasiDataIsian(dto.data_isian);
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const tpl = await tx.templateSurat.findUnique({ where: { id: dto.id_template } });
      if (!tpl) throw new NotFoundException('Template surat tidak ditemukan');
      if (!tpl.is_active) throw new UnprocessableEntityException('Template surat sudah dinonaktifkan');

      const nilai = await this.susunNilaiPlaceholder(tx, jenjang, dto.id_siswa ?? null, isian, null);
      const konten = renderKontenSurat(tpl.template_html, nilai);
      return tx.suratDigital.create({
        data: {
          id_template: tpl.id,
          id_siswa: dto.id_siswa ?? null,
          jenis_surat: tpl.jenis_surat,
          data_isian: isian,
          konten_final: konten,
          status_surat: 'DRAFT',
          is_locked: false,
        },
        include: INCLUDE_SURAT,
      });
    });
    return ok(keSuratDetail(row), 'Draf surat dibuat');
  }

  async ubah(id: string, dto: UpdateSuratDto, aktor: Aktor) {
    if (dto.id_template === undefined && dto.id_siswa === undefined && dto.data_isian === undefined) {
      throw new BadRequestException('Tidak ada field yang diubah');
    }
    const jenjang = this.tenant.jenjang;
    const isianBaru = dto.data_isian !== undefined ? normalisasiDataIsian(dto.data_isian) : undefined;

    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.suratDigital.findUnique({ where: { id } });
      if (!lama) throw new NotFoundException('Surat tidak ditemukan');
      if (lama.is_locked || lama.status_surat === 'DITANDATANGANI') {
        throw new HttpException('Surat sudah ditandatangani dan terkunci', HttpStatus.LOCKED);
      }
      if (lama.status_surat !== 'DRAFT') {
        throw new ConflictException(`Surat berstatus ${lama.status_surat}, hanya DRAFT yang dapat diubah`);
      }

      const idTemplate = dto.id_template ?? lama.id_template;
      const tpl = await tx.templateSurat.findUnique({ where: { id: idTemplate } });
      if (!tpl) throw new NotFoundException('Template surat tidak ditemukan');
      if (dto.id_template !== undefined && !tpl.is_active) {
        throw new UnprocessableEntityException('Template surat sudah dinonaktifkan');
      }

      const idSiswa = dto.id_siswa !== undefined ? dto.id_siswa : lama.id_siswa;
      const isian = isianBaru ?? bacaRecordString(lama.data_isian);
      const nilai = await this.susunNilaiPlaceholder(tx, jenjang, idSiswa, isian, null);
      const konten = renderKontenSurat(tpl.template_html, nilai);

      return tx.suratDigital.update({
        where: { id },
        data: {
          id_template: tpl.id,
          id_siswa: idSiswa,
          jenis_surat: tpl.jenis_surat,
          data_isian: isian,
          konten_final: konten,
        },
        include: INCLUDE_SURAT,
      });
    });
    return ok(keSuratDetail(row), 'Draf surat diperbarui');
  }

  /** `POST /surat/:id/ajukan` (ADM-28): menerbitkan nomor urut unik ber-advisory lock dan mengubah `DRAFT` → `DIAJUKAN`. */
  async ajukan(id: string, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const sekarang = new Date();
    const wib = new Date(sekarang.getTime() + 7 * 3_600_000);
    const tahun = wib.getUTCFullYear();
    const bulanRomawi = BULAN_ROMAWI[wib.getUTCMonth()] ?? 'I';

    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string; status_surat: string }[]>`
        SELECT id, status_surat FROM surat_digital WHERE id = ${id}::uuid FOR UPDATE`;
      if (!locked) throw new NotFoundException('Surat tidak ditemukan');
      if (locked.status_surat !== 'DRAFT') {
        throw new ConflictException(`Surat berstatus ${locked.status_surat}, hanya DRAFT yang dapat diajukan`);
      }

      const surat = await tx.suratDigital.findUnique({ where: { id }, include: { template: true } });
      if (!surat) throw new NotFoundException('Surat tidak ditemukan');

      // Kunci penomoran per jenjang + tahun agar dua pengajuan paralel tidak bentrok nomor surat.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`no_surat:${jenjang}:${tahun}`}))`;
      const [urutBaris] = await tx.$queryRaw<{ maks: number }[]>`
        SELECT COALESCE(MAX(NULLIF(substring(no_surat FROM '^([0-9]+)/'), '')::int), 0)::int AS maks
        FROM surat_digital
        WHERE no_surat LIKE ${`%/${tahun}`}`;
      const urut = (urutBaris?.maks ?? 0) + 1;
      const kodeJenis = KODE_JENIS_NOMOR[surat.jenis_surat] ?? 'SRT';
      const noSurat = `${String(urut).padStart(3, '0')}/${kodeJenis}-${jenjang}/${bulanRomawi}/${tahun}`;

      const isian = bacaRecordString(surat.data_isian);
      const nilai = await this.susunNilaiPlaceholder(tx, jenjang, surat.id_siswa, isian, noSurat, sekarang);
      const konten = renderKontenSurat(surat.template.template_html, nilai);

      return tx.suratDigital.update({
        where: { id },
        data: { no_surat: noSurat, konten_final: konten, status_surat: 'DIAJUKAN' },
        include: INCLUDE_SURAT,
      });
    });
    return ok(keSuratDetail(row), `Surat diajukan dengan nomor ${row.no_surat}`);
  }

  /**
   * `POST /surat/:id/tanda-tangan` (ADM-29, KEPALA_SEKOLAH / SUPER_ADMIN):
   * 1. Gagal cepat sebelum mengunci bila `HMAC_SIGNATURE_SECRET` atau penyimpanan berkas belum siap.
   * 2. Dalam satu transaksi: kunci baris (`FOR UPDATE`), pastikan `DIAJUKAN`, siapkan `storage_objects` `PENDING` + immutable
   *    (`modul_asal = 'SURAT'`), tandatangani & kunci `surat_digital` (`barcode_ttd = hmac` 64 char).
   * 3. Setelah commit: rakit HTML A4 ber-QR verifikasi dan antrekan ke `pdf-render`.
   */
  async tandaTangani(id: string, user: AuthUser, aktor: Aktor) {
    try {
      bacaRahasiaTtd();
    } catch {
      throw new ServiceUnavailableException('HMAC_SIGNATURE_SECRET belum diisi: surat tidak bisa ditandatangani');
    }
    const bucket = this.storage.bucketAktif();
    const jenjang = this.tenant.jenjang;
    const sekarang = new Date();
    const tahun = sekarang.getUTCFullYear();
    const idStorage = randomUUID();
    const key = `${jenjang.toLowerCase()}/surat/${tahun}/${idStorage}`;
    const hmac = signTtd(jenjang, 'SURAT', id, idStorage);

    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string; status_surat: string }[]>`
        SELECT id, status_surat FROM surat_digital WHERE id = ${id}::uuid FOR UPDATE`;
      if (!locked) throw new NotFoundException('Surat tidak ditemukan');
      if (locked.status_surat !== 'DIAJUKAN') {
        throw new ConflictException(`Surat berstatus ${locked.status_surat}, hanya DIAJUKAN yang dapat ditandatangani`);
      }

      const guru = await tx.guru.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });

      await tx.$executeRaw`
        INSERT INTO schema_yayasan.storage_objects
          (id, jenjang_unit, r2_bucket, r2_object_key, original_filename, mime_type,
           status_berkas, is_immutable_signed_pdf, modul_asal, id_record_asal, updated_at)
        VALUES
          (${idStorage}::uuid, ${jenjang}, ${bucket}, ${key}, ${`surat-${id}.pdf`}, 'application/pdf',
           'PENDING', TRUE, 'SURAT', ${id}::uuid, now())`;

      return tx.suratDigital.update({
        where: { id },
        data: {
          status_surat: 'DITANDATANGANI',
          id_penanda_tangan: guru?.id ?? null,
          barcode_ttd: hmac,
          signed_at: sekarang,
          is_locked: true,
        },
        include: INCLUDE_SURAT,
      });
    });

    // Setelah commit: antrekan render PDF ber-QR (kegagalan Redis tidak membatalkan tanda tangan yang sudah terkunci).
    try {
      const [unit, penyetuju] = await Promise.all([
        this.tenant.yayasan.unitJenjang.findUnique({ where: { kode_jenjang: jenjang }, select: { alamat: true } }),
        this.tenant.yayasan.user.findUnique({ where: { id: user.sub }, select: { nama_lengkap: true } }),
      ]);
      const web = process.env.PUBLIC_WEB_URL?.trim();
      const tautan = web
        ? tautanHalamanVerifikasi(web, `${idStorage}.${hmac}`)
        : tautanVerifikasi(process.env.PUBLIC_API_URL ?? 'http://localhost:3000', idStorage, hmac);
      const qrDataUrl = await QRCode.toDataURL(tautan, { margin: 1, width: 240, errorCorrectionLevel: 'M' });
      const html = bangunHtmlPdfSurat({
        jenjang,
        sekolah: `${jenjang} Swasta Bina Taruna Medan`,
        alamat: unit?.alamat?.trim() || 'Jl. Marelan Raya III No. 100',
        no_surat: row.no_surat ?? '-',
        jenis_surat: row.jenis_surat,
        konten_final: row.konten_final ?? '',
        penanda_tangan: row.penanda_tangan?.nama_lengkap ?? penyetuju?.nama_lengkap ?? 'Kepala Sekolah',
        nip_penanda_tangan: row.penanda_tangan?.nip ?? null,
        tanggal_ttd: formatTanggalWib(row.signed_at ?? sekarang),
        qr_data_url: qrDataUrl,
        tautan_verifikasi: tautan,
      });
      const namaBerkas = `surat-${(row.no_surat ?? row.id).replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;
      await this.queue.enqueuePdfRender(idStorage, { id_storage: idStorage, jenjang, nama_berkas: namaBerkas, html });
    } catch (e) {
      this.log.error(`PDF surat ${id} gagal diantrekan (id_storage ${idStorage}): ${(e as Error).message}`);
    }

    return ok(keSuratDetail(row), 'Surat berhasil ditandatangani. PDF sedang diproses');
  }

  /** `GET /surat/:id/pdf` (ADM-28, SO-08): mengalirkan PDF surat resmi dari penyimpanan setelah pemeriksaan hak. */
  async bukaPdf(id: string, user: AuthUser): Promise<StreamableFile> {
    const jenjang = this.tenant.jenjang;
    const row = await this.tenant.db.suratDigital.findUnique({
      where: { id },
      select: { id: true, no_surat: true, id_siswa: true, status_surat: true, id_storage_object_pdf: true },
    });
    if (!row) throw new NotFoundException('Surat tidak ditemukan');

    if (!hasRole(user, [...ROLE_STAF_SURAT], jenjang)) {
      if (!row.id_siswa) throw new ForbiddenException('Anda tidak berhak mengunduh surat ini');
      await this.siswaMilikUser(row.id_siswa, user);
    }

    if (!row.id_storage_object_pdf) {
      if (row.status_surat === 'DITANDATANGANI') {
        throw new ConflictException('PDF surat sedang diproses. Coba lagi beberapa saat lagi');
      }
      throw new NotFoundException('Surat belum ditandatangani');
    }

    const b = await this.storage.buka(row.id_storage_object_pdf);
    const namaFile = `surat-${(row.no_surat ?? row.id).replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;
    return new StreamableFile(b.stream, {
      type: 'application/pdf',
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(namaFile)}`,
      ...(b.ukuran !== null ? { length: b.ukuran } : {}),
    });
  }

  // ─── Helper internal ─────────────────────────────────────────────

  private async susunNilaiPlaceholder(
    tx: Prisma.TransactionClient,
    jenjang: Jenjang,
    idSiswa: string | null,
    isianKlien: Record<string, string>,
    noSurat: string | null,
    tanggal = new Date(),
  ): Promise<Record<string, string>> {
    const [unit, semAktif] = await Promise.all([
      this.tenant.yayasan.unitJenjang.findUnique({ where: { kode_jenjang: jenjang }, select: { alamat: true } }),
      tx.semester.findFirst({ where: { is_active: true }, include: { tahun_ajaran: { select: { nama: true } } } }),
    ]);

    const otomatis: Record<string, string> = {
      no_surat: noSurat ?? '(Belum diterbitkan)',
      tanggal_surat: formatTanggalWib(tanggal),
      nama_sekolah: `${jenjang} Swasta Bina Taruna Medan`,
      jenjang,
      alamat_sekolah: unit?.alamat?.trim() || 'Jl. Marelan Raya III No. 100',
      tahun_ajaran: semAktif?.tahun_ajaran.nama ?? '-',
      semester: semAktif?.nama ?? '-',
    };

    if (idSiswa) {
      const siswa = await tx.siswa.findFirst({
        where: { id: idSiswa, deleted_at: null },
        include: {
          penempatan_siswa: {
            orderBy: [{ created_at: 'desc' }],
            take: 1,
            include: { rombel: { include: { kelas: { select: { nama_kelas: true, tingkat: true } } } } },
          },
          mutasi_siswa: {
            orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }],
            take: 1,
          },
        },
      });
      if (!siswa) throw new NotFoundException('Data siswa tidak ditemukan');
      const penempatan = siswa.penempatan_siswa[0];
      const mutasi = siswa.mutasi_siswa[0];
      otomatis.nama_siswa = siswa.nama_lengkap;
      otomatis.nis = siswa.nis;
      otomatis.nisn = siswa.nisn ?? '-';
      otomatis.tempat_lahir = siswa.tempat_lahir ?? '-';
      otomatis.tanggal_lahir = siswa.tanggal_lahir ? formatTanggalWib(siswa.tanggal_lahir) : '-';
      otomatis.jenis_kelamin = siswa.jenis_kelamin === 'L' ? 'Laki-laki' : siswa.jenis_kelamin === 'P' ? 'Perempuan' : '-';
      otomatis.agama = siswa.agama ?? '-';
      otomatis.alamat_siswa = siswa.alamat ?? '-';
      otomatis.kelas = penempatan?.rombel.kelas.nama_kelas ?? '-';
      otomatis.rombel = penempatan?.rombel.nama_rombel ?? '-';
      if (mutasi) {
        otomatis.jenis_mutasi = mutasi.jenis;
        otomatis.tanggal_mutasi = formatTanggalWib(mutasi.tanggal);
        otomatis.sekolah_asal_tujuan = mutasi.sekolah_asal_tujuan ?? '-';
        otomatis.alasan_mutasi = mutasi.alasan ?? '-';
      }
    }

    // Nilai klien mengisi field khusus template, tetapi `no_surat` selalu dikendalikan server.
    return { ...otomatis, ...isianKlien, no_surat: otomatis.no_surat };
  }

  /** SISWA: dirinya sendiri. ORANG_TUA: `id_siswa` wajib dan diverifikasi lewat `siswa_ortu` (CLAUDE.md §4). */
  private async siswaMilikUser(idSiswa: string | undefined, user: AuthUser): Promise<string> {
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;
    if (hasRole(user, ['SISWA'], jenjang)) {
      const s = await db.siswa.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
      if (!s || (idSiswa && idSiswa !== s.id)) throw new ForbiddenException('Anda tidak berhak mengakses surat ini');
      return s.id;
    }
    if (hasRole(user, ['ORANG_TUA'], jenjang)) {
      if (!idSiswa) throw new ForbiddenException('id_siswa anak wajib dikirim');
      const anak = await db.siswaOrtu.findFirst({
        where: { id_siswa: idSiswa, orang_tua: { id_user: user.sub } },
        select: { id: true },
      });
      if (!anak) throw new ForbiddenException('Siswa ini bukan anak Anda');
      return idSiswa;
    }
    throw new ForbiddenException('Role Anda tidak diizinkan');
  }
}
