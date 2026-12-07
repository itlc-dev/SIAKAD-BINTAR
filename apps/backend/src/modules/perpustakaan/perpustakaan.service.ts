import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  LAMA_PINJAM_HARI_BAWAAN,
  TARIF_DENDA_HARIAN_BAWAAN,
  type BebasPustakaRingkasan,
  type BukuDetail,
  type BukuItem,
  type EksemplarBukuItem,
  type EksemplarScanDetail,
  type HasilImportBuku,
  type HasilKembaliPeminjaman,
  type Jenjang,
  type KategoriBukuItem,
  type KondisiEksemplar,
  type PeminjamPerpustakaanItem,
  type PeminjamanItem,
  type RingkasanPerpustakaan,
  type Role,
  type StatusEksemplar,
  type StatusPeminjaman,
} from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { SYSTEM_USER_ID } from '../../common/decorators/aktor.decorator';
import type { AuthUser } from '../../common/guards/access';
import type { Prisma } from '../../generated/yayasan';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type {
  CreateBukuDto,
  CreateEksemplarDto,
  CreateKategoriBukuDto,
  CreatePeminjamanDto,
  ImportBukuDto,
  KembalikanPeminjamanDto,
  ListBukuQueryDto,
  ListKategoriBukuQueryDto,
  ListPeminjamQueryDto,
  ListPeminjamanQueryDto,
  ListPeminjamanSayaQueryDto,
  UpdateBukuDto,
  UpdateEksemplarDto,
  UpdateKategoriBukuDto,
} from './perpustakaan.dto';

const MS_PER_HARI = 86_400_000;

function keTanggal(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function parseTanggal(teks: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(teks);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const da = Number(m[3]);
  const d = new Date(Date.UTC(y, mo - 1, da));
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== da) return null;
  return d;
}

export function tarifDendaHarian(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.PERPUSTAKAAN_DENDA_PER_HARI);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : TARIF_DENDA_HARIAN_BAWAAN;
}

export function lamaPinjamHari(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.PERPUSTAKAAN_LAMA_PINJAM_HARI);
  return Number.isInteger(n) && n >= 1 && n <= 365 ? n : LAMA_PINJAM_HARI_BAWAAN;
}

/** Tanggal hari ini di zona WIB (`+07:00`) sebagai `Date` UTC 00:00:00 untuk kolom DATE PostgreSQL. */
export function hariIniWib(sekarang = new Date()): Date {
  const wib = new Date(sekarang.getTime() + 7 * 3_600_000);
  return new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()));
}

/** Selisih hari keterlambatan (`tglAcuan - tglWajibKembali`), minimal 0. */
export function hitungHariTerlambat(tglWajibKembali: Date, tglAcuan: Date): number {
  const wajib = Date.UTC(tglWajibKembali.getUTCFullYear(), tglWajibKembali.getUTCMonth(), tglWajibKembali.getUTCDate());
  const acuan = Date.UTC(tglAcuan.getUTCFullYear(), tglAcuan.getUTCMonth(), tglAcuan.getUTCDate());
  return Math.max(0, Math.floor((acuan - wajib) / MS_PER_HARI));
}

const INCLUDE_BUKU = { kategori: { select: { kode_kategori: true, nama_kategori: true } } } as const;
const INCLUDE_PEMINJAMAN = {
  peminjam: { select: { nama_lengkap: true, username: true } },
  unit_jenjang: { select: { kode_jenjang: true } },
  eksemplar: { include: { buku: { select: { id: true, judul: true } } } },
  petugas_pinjam: { select: { nama_lengkap: true } },
  petugas_kembali: { select: { nama_lengkap: true } },
} as const;

type BarisBuku = Prisma.BukuGetPayload<{ include: typeof INCLUDE_BUKU }>;
type BarisEksemplar = Prisma.EksemplarBukuGetPayload<object>;
type BarisPeminjaman = Prisma.PeminjamanGetPayload<{ include: typeof INCLUDE_PEMINJAMAN }>;

function keBuku(b: BarisBuku): BukuItem {
  return {
    id: b.id,
    id_kategori: b.id_kategori,
    kode_kategori: b.kategori.kode_kategori,
    nama_kategori: b.kategori.nama_kategori,
    isbn: b.isbn,
    judul: b.judul,
    pengarang: b.pengarang,
    penerbit: b.penerbit,
    tahun_terbit: b.tahun_terbit,
    jumlah_eksemplar: b.jumlah_eksemplar,
    jumlah_tersedia: b.jumlah_tersedia,
    lokasi_rak: b.lokasi_rak,
    foto_url: b.foto_url,
    created_at: b.created_at.toISOString(),
    updated_at: b.updated_at.toISOString(),
  };
}

function keEksemplar(e: BarisEksemplar): EksemplarBukuItem {
  return {
    id: e.id,
    id_buku: e.id_buku,
    kode_eksemplar: e.kode_eksemplar,
    kondisi: e.kondisi as KondisiEksemplar,
    status: e.status as StatusEksemplar,
    created_at: e.created_at.toISOString(),
    updated_at: e.updated_at.toISOString(),
  };
}

function kePeminjaman(p: BarisPeminjaman, hariIni: Date, tarif: number): PeminjamanItem {
  const aktif = p.tgl_kembali === null && (p.status_peminjaman === 'DIPINJAM' || p.status_peminjaman === 'TERLAMBAT');
  const acuan = aktif ? hariIni : (p.tgl_kembali ?? hariIni);
  const hariTerlambat = hitungHariTerlambat(p.tgl_wajib_kembali, acuan);
  const dendaTercatat = Number(p.denda ?? 0);
  const estimasiDenda = aktif ? hariTerlambat * tarif : dendaTercatat;
  const statusEfektif: StatusPeminjaman = aktif
    ? hariTerlambat > 0
      ? 'TERLAMBAT'
      : 'DIPINJAM'
    : p.status_peminjaman === 'TERLAMBAT'
      ? 'DIKEMBALIKAN'
      : (p.status_peminjaman as StatusPeminjaman);

  return {
    id: p.id,
    id_peminjam: p.id_peminjam,
    nama_peminjam: p.peminjam.nama_lengkap,
    username_peminjam: p.peminjam.username,
    kode_jenjang: (p.unit_jenjang?.kode_jenjang as Jenjang | null) ?? null,
    id_eksemplar: p.id_eksemplar,
    kode_eksemplar: p.eksemplar.kode_eksemplar,
    id_buku: p.eksemplar.buku.id,
    judul_buku: p.eksemplar.buku.judul,
    id_petugas_pinjam: p.id_petugas_pinjam,
    nama_petugas_pinjam: p.petugas_pinjam?.nama_lengkap ?? null,
    id_petugas_kembali: p.id_petugas_kembali,
    nama_petugas_kembali: p.petugas_kembali?.nama_lengkap ?? null,
    tgl_pinjam: keTanggal(p.tgl_pinjam),
    tgl_wajib_kembali: keTanggal(p.tgl_wajib_kembali),
    tgl_kembali: p.tgl_kembali ? keTanggal(p.tgl_kembali) : null,
    status_peminjaman: statusEfektif,
    terlambat: hariTerlambat > 0 && aktif,
    hari_terlambat: hariTerlambat,
    denda: dendaTercatat,
    estimasi_denda: estimasiDenda,
    catatan: p.catatan,
    created_at: p.created_at.toISOString(),
    updated_at: p.updated_at.toISOString(),
  };
}

/**
 * Layanan Perpustakaan Yayasan terpusat di `schema_yayasan` (S2 / F3-04; layar ADM-31, ADM-32, SO-07, portal `perpustakaan.`).
 * - Satu katalog dan sirkulasi untuk seluruh jenjang SD–SMK.
 * - Transaksi pinjam/kembali memakai `FOR UPDATE` pada `eksemplar_buku` agar satu buku tidak dipinjam ganda serentak.
 * - `jumlah_eksemplar` & `jumlah_tersedia` dijaga otomatis oleh trigger `trg_sinkron_jumlah_buku`.
 */
@Injectable()
export class PerpustakaanService {
  constructor(private readonly tenant: TenantPrisma) {}

  // ─── Ringkasan Dasbor ────────────────────────────────────────────

  async ringkasan() {
    const db = this.tenant.yayasan;
    const hariIni = hariIniWib();
    const [totalKategori, totalJudul, agregatBuku, sedangDipinjam, terlambat] = await Promise.all([
      db.kategoriBuku.count(),
      db.buku.count(),
      db.buku.aggregate({ _sum: { jumlah_eksemplar: true, jumlah_tersedia: true } }),
      db.peminjaman.count({ where: { tgl_kembali: null, status_peminjaman: { in: ['DIPINJAM', 'TERLAMBAT'] } } }),
      db.peminjaman.count({
        where: { tgl_kembali: null, status_peminjaman: { in: ['DIPINJAM', 'TERLAMBAT'] }, tgl_wajib_kembali: { lt: hariIni } },
      }),
    ]);
    const data: RingkasanPerpustakaan = {
      total_kategori: totalKategori,
      total_judul: totalJudul,
      total_eksemplar: agregatBuku._sum.jumlah_eksemplar ?? 0,
      total_tersedia: agregatBuku._sum.jumlah_tersedia ?? 0,
      sedang_dipinjam: sedangDipinjam,
      terlambat,
      tarif_denda_harian: tarifDendaHarian(),
      lama_pinjam_hari: lamaPinjamHari(),
    };
    return ok(data);
  }

  // ─── Kategori Buku ───────────────────────────────────────────────

  async daftarKategori(q: ListKategoriBukuQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 50;
    const where: Prisma.KategoriBukuWhereInput = q.q
      ? { OR: [{ nama_kategori: { contains: q.q, mode: 'insensitive' } }, { kode_kategori: { contains: q.q, mode: 'insensitive' } }] }
      : {};
    const db = this.tenant.yayasan;
    const [rows, total] = await Promise.all([
      db.kategoriBuku.findMany({
        where,
        include: { _count: { select: { buku: true } } },
        orderBy: [{ nama_kategori: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.kategoriBuku.count({ where }),
    ]);
    const data: KategoriBukuItem[] = rows.map((k) => ({
      id: k.id,
      kode_kategori: k.kode_kategori,
      nama_kategori: k.nama_kategori,
      jumlah_buku: k._count.buku,
      created_at: k.created_at.toISOString(),
    }));
    return paged(data, page, limit, total);
  }

  async buatKategori(dto: CreateKategoriBukuDto, aktor: Aktor) {
    const row = await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const ada = await tx.kategoriBuku.findUnique({ where: { kode_kategori: dto.kode_kategori }, select: { id: true } });
      if (ada) throw new ConflictException(`Kode kategori "${dto.kode_kategori}" sudah digunakan`);
      return tx.kategoriBuku.create({
        data: { kode_kategori: dto.kode_kategori, nama_kategori: dto.nama_kategori },
      });
    });
    const data: KategoriBukuItem = {
      id: row.id,
      kode_kategori: row.kode_kategori,
      nama_kategori: row.nama_kategori,
      jumlah_buku: 0,
      created_at: row.created_at.toISOString(),
    };
    return ok(data, 'Kategori buku dibuat');
  }

  async ubahKategori(id: string, dto: UpdateKategoriBukuDto, aktor: Aktor) {
    if (dto.kode_kategori === undefined && dto.nama_kategori === undefined) {
      throw new BadRequestException('Tidak ada field yang diubah');
    }
    const row = await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const lama = await tx.kategoriBuku.findUnique({ where: { id } });
      if (!lama) throw new NotFoundException('Kategori buku tidak ditemukan');
      if (dto.kode_kategori && dto.kode_kategori !== lama.kode_kategori) {
        const bentrok = await tx.kategoriBuku.findUnique({ where: { kode_kategori: dto.kode_kategori }, select: { id: true } });
        if (bentrok) throw new ConflictException(`Kode kategori "${dto.kode_kategori}" sudah digunakan`);
      }
      return tx.kategoriBuku.update({
        where: { id },
        data: {
          ...(dto.kode_kategori !== undefined ? { kode_kategori: dto.kode_kategori } : {}),
          ...(dto.nama_kategori !== undefined ? { nama_kategori: dto.nama_kategori } : {}),
        },
        include: { _count: { select: { buku: true } } },
      });
    });
    const data: KategoriBukuItem = {
      id: row.id,
      kode_kategori: row.kode_kategori,
      nama_kategori: row.nama_kategori,
      jumlah_buku: row._count.buku,
      created_at: row.created_at.toISOString(),
    };
    return ok(data, 'Kategori buku diperbarui');
  }

  async hapusKategori(id: string, aktor: Aktor) {
    await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const ada = await tx.kategoriBuku.findUnique({ where: { id }, include: { _count: { select: { buku: true } } } });
      if (!ada) throw new NotFoundException('Kategori buku tidak ditemukan');
      if (ada._count.buku > 0) throw new ConflictException('Kategori masih dipakai oleh buku di katalog');
      await tx.kategoriBuku.delete({ where: { id } });
    });
    return ok({ id }, 'Kategori buku dihapus');
  }

  // ─── Katalog Buku & Eksemplar (ADM-31, OPAC) ─────────────────────

  async daftarBuku(q: ListBukuQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.BukuWhereInput = {
      ...(q.id_kategori ? { id_kategori: q.id_kategori } : {}),
      ...(q.tersedia === true ? { jumlah_tersedia: { gt: 0 } } : q.tersedia === false ? { jumlah_tersedia: 0 } : {}),
      ...(q.q
        ? {
            OR: [
              { judul: { contains: q.q, mode: 'insensitive' } },
              { pengarang: { contains: q.q, mode: 'insensitive' } },
              { penerbit: { contains: q.q, mode: 'insensitive' } },
              { isbn: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const db = this.tenant.yayasan;
    const [rows, total] = await Promise.all([
      db.buku.findMany({
        where,
        include: INCLUDE_BUKU,
        orderBy: [{ judul: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.buku.count({ where }),
    ]);
    return paged(rows.map(keBuku), page, limit, total);
  }

  async detailBuku(id: string) {
    const row = await this.tenant.yayasan.buku.findUnique({
      where: { id },
      include: { ...INCLUDE_BUKU, eksemplar_buku: { orderBy: [{ kode_eksemplar: 'asc' }] } },
    });
    if (!row) throw new NotFoundException('Buku tidak ditemukan');
    const detail: BukuDetail = { ...keBuku(row), eksemplar: row.eksemplar_buku.map(keEksemplar) };
    return ok(detail);
  }

  async buatBuku(dto: CreateBukuDto, aktor: Aktor) {
    const row = await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const kat = await tx.kategoriBuku.findUnique({ where: { id: dto.id_kategori }, select: { id: true } });
      if (!kat) throw new UnprocessableEntityException([{ field: 'id_kategori', message: 'Kategori buku tidak ditemukan' }]);
      return tx.buku.create({
        data: {
          id_kategori: dto.id_kategori,
          judul: dto.judul,
          isbn: dto.isbn ?? null,
          pengarang: dto.pengarang ?? null,
          penerbit: dto.penerbit ?? null,
          tahun_terbit: dto.tahun_terbit ?? null,
          lokasi_rak: dto.lokasi_rak ?? null,
        },
        include: INCLUDE_BUKU,
      });
    });
    return ok(keBuku(row), 'Buku ditambahkan ke katalog');
  }

  async ubahBuku(id: string, dto: UpdateBukuDto, aktor: Aktor) {
    if (!Object.values(dto).some((v) => v !== undefined)) {
      throw new BadRequestException('Tidak ada field yang diubah');
    }
    const row = await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const ada = await tx.buku.findUnique({ where: { id }, select: { id: true } });
      if (!ada) throw new NotFoundException('Buku tidak ditemukan');
      if (dto.id_kategori !== undefined) {
        const kat = await tx.kategoriBuku.findUnique({ where: { id: dto.id_kategori }, select: { id: true } });
        if (!kat) throw new UnprocessableEntityException([{ field: 'id_kategori', message: 'Kategori buku tidak ditemukan' }]);
      }
      return tx.buku.update({
        where: { id },
        data: {
          ...(dto.id_kategori !== undefined ? { id_kategori: dto.id_kategori } : {}),
          ...(dto.judul !== undefined ? { judul: dto.judul } : {}),
          ...(dto.isbn !== undefined ? { isbn: dto.isbn } : {}),
          ...(dto.pengarang !== undefined ? { pengarang: dto.pengarang } : {}),
          ...(dto.penerbit !== undefined ? { penerbit: dto.penerbit } : {}),
          ...(dto.tahun_terbit !== undefined ? { tahun_terbit: dto.tahun_terbit } : {}),
          ...(dto.lokasi_rak !== undefined ? { lokasi_rak: dto.lokasi_rak } : {}),
        },
        include: INCLUDE_BUKU,
      });
    });
    return ok(keBuku(row), 'Data buku diperbarui');
  }

  async tambahEksemplar(idBuku: string, dto: CreateEksemplarDto, aktor: Aktor) {
    const kondisi: KondisiEksemplar = dto.kondisi ?? 'BAIK';
    const statusAwal: StatusEksemplar = kondisi === 'HILANG' ? 'HILANG' : kondisi === 'RUSAK_BERAT' ? 'RUSAK' : 'TERSEDIA';
    const row = await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const buku = await tx.buku.findUnique({ where: { id: idBuku }, select: { id: true } });
      if (!buku) throw new NotFoundException('Buku tidak ditemukan');
      const adaKode = await tx.eksemplarBuku.findUnique({ where: { kode_eksemplar: dto.kode_eksemplar }, select: { id: true } });
      if (adaKode) throw new ConflictException(`Kode eksemplar "${dto.kode_eksemplar}" sudah terdaftar`);
      return tx.eksemplarBuku.create({
        data: { id_buku: idBuku, kode_eksemplar: dto.kode_eksemplar, kondisi, status: statusAwal },
      });
    });
    return ok(keEksemplar(row), 'Eksemplar buku ditambahkan');
  }

  async ubahEksemplar(id: string, dto: UpdateEksemplarDto, aktor: Aktor) {
    if (dto.kondisi === undefined && dto.status === undefined) {
      throw new BadRequestException('Tidak ada field yang diubah');
    }
    const row = await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const lama = await tx.eksemplarBuku.findUnique({ where: { id } });
      if (!lama) throw new NotFoundException('Eksemplar buku tidak ditemukan');
      if (lama.status === 'DIPINJAM') {
        throw new ConflictException('Eksemplar sedang dipinjam; proses pengembalian terlebih dahulu');
      }
      const kondisiBaru = (dto.kondisi ?? lama.kondisi) as KondisiEksemplar;
      const statusBaru =
        dto.status ?? (kondisiBaru === 'HILANG' ? 'HILANG' : kondisiBaru === 'RUSAK_BERAT' ? 'RUSAK' : lama.status);
      return tx.eksemplarBuku.update({
        where: { id },
        data: { kondisi: kondisiBaru, status: statusBaru },
      });
    });
    return ok(keEksemplar(row), 'Eksemplar buku diperbarui');
  }

  /** `GET /perpustakaan/eksemplar/kode/:kode` (ADM-32): cari eksemplar lewat pemindaian barcode USB. */
  async cariEksemplarByKode(kodeMentah: string) {
    const kode = kodeMentah.trim().toUpperCase();
    const row = await this.tenant.yayasan.eksemplarBuku.findUnique({
      where: { kode_eksemplar: kode },
      include: {
        buku: { select: { judul: true, pengarang: true, lokasi_rak: true } },
        peminjaman: {
          where: { tgl_kembali: null, status_peminjaman: { in: ['DIPINJAM', 'TERLAMBAT'] } },
          orderBy: { created_at: 'desc' },
          take: 1,
          include: INCLUDE_PEMINJAMAN,
        },
      },
    });
    if (!row) throw new NotFoundException(`Eksemplar dengan kode "${kode}" tidak ditemukan`);
    const hariIni = hariIniWib();
    const tarif = tarifDendaHarian();
    const data: EksemplarScanDetail = {
      ...keEksemplar(row),
      judul_buku: row.buku.judul,
      pengarang: row.buku.pengarang,
      lokasi_rak: row.buku.lokasi_rak,
      peminjaman_aktif: row.peminjaman[0] ? kePeminjaman(row.peminjaman[0], hariIni, tarif) : null,
    };
    return ok(data);
  }

  /** `POST /perpustakaan/import`: impor massal katalog buku beserta eksemplar awalnya. */
  async importBuku(dto: ImportBukuDto, aktor: Aktor) {
    let berhasil = 0;
    let eksemplarDibuat = 0;
    const gagal: Array<{ baris: number; pesan: string }> = [];

    await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const petaKategori = new Map<string, string>();
      const katAda = await tx.kategoriBuku.findMany({ select: { id: true, kode_kategori: true } });
      for (const k of katAda) petaKategori.set(k.kode_kategori, k.id);

      for (let i = 0; i < dto.items.length; i++) {
        const item = dto.items[i]!;
        const baris = i + 1;
        try {
          let idKategori = petaKategori.get(item.kode_kategori);
          if (!idKategori) {
            if (!item.nama_kategori) {
              gagal.push({ baris, pesan: `Kategori "${item.kode_kategori}" belum terdaftar dan nama_kategori kosong` });
              continue;
            }
            const baruKat = await tx.kategoriBuku.create({
              data: { kode_kategori: item.kode_kategori, nama_kategori: item.nama_kategori },
            });
            idKategori = baruKat.id;
            petaKategori.set(item.kode_kategori, idKategori);
          }

          const buku = await tx.buku.create({
            data: {
              id_kategori: idKategori,
              judul: item.judul,
              isbn: item.isbn ?? null,
              pengarang: item.pengarang ?? null,
              penerbit: item.penerbit ?? null,
              tahun_terbit: item.tahun_terbit ?? null,
              lokasi_rak: item.lokasi_rak ?? null,
            },
          });
          berhasil++;

          if (item.kode_eksemplar?.length) {
            const unik = [...new Set(item.kode_eksemplar)];
            for (const kode of unik) {
              const dup = await tx.eksemplarBuku.findUnique({ where: { kode_eksemplar: kode }, select: { id: true } });
              if (dup) {
                gagal.push({ baris, pesan: `Kode eksemplar "${kode}" sudah terdaftar (dilewati)` });
                continue;
              }
              await tx.eksemplarBuku.create({
                data: { id_buku: buku.id, kode_eksemplar: kode, kondisi: 'BAIK', status: 'TERSEDIA' },
              });
              eksemplarDibuat++;
            }
          }
        } catch (err) {
          gagal.push({ baris, pesan: err instanceof Error ? err.message : 'Gagal mengimpor baris' });
        }
      }
    });

    const hasil: HasilImportBuku = { berhasil, eksemplar_dibuat: eksemplarDibuat, gagal };
    return ok(hasil, `Impor selesai: ${berhasil} judul dan ${eksemplarDibuat} eksemplar ditambahkan`);
  }

  // ─── Sirkulasi Peminjaman & Pengembalian (ADM-32, SO-07) ─────────

  /**
   * `GET /perpustakaan/peminjam`: pencarian pengguna lintas jenjang (siswa, guru, tendik) untuk meja sirkulasi
   * di portal `perpustakaan.` maupun subdomain unit, tanpa membutuhkan header `X-Jenjang`.
   */
  async daftarPeminjam(q: ListPeminjamQueryDto) {
    const limit = q.limit ?? 10;
    const where: Prisma.UserWhereInput = {
      deleted_at: null,
      is_active: true,
      id: { not: SYSTEM_USER_ID },
      NOT: { user_roles: { some: { role: { nama_role: 'DEVELOPER' } } } },
      ...(q.jenjang ? { user_jenjang_access: { some: { unit_jenjang: { kode_jenjang: q.jenjang } } } } : {}),
      ...(q.q
        ? {
            OR: [
              { nama_lengkap: { contains: q.q, mode: 'insensitive' } },
              { username: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const rows = await this.tenant.yayasan.user.findMany({
      where,
      select: {
        id: true,
        username: true,
        nama_lengkap: true,
        user_jenjang_access: {
          orderBy: [{ is_primary: 'desc' }, { created_at: 'asc' }],
          select: { unit_jenjang: { select: { kode_jenjang: true } } },
        },
        user_roles: {
          select: { role: { select: { nama_role: true } } },
        },
        _count: {
          select: {
            peminjaman_buku: { where: { tgl_kembali: null, status_peminjaman: { in: ['DIPINJAM', 'TERLAMBAT'] } } },
          },
        },
      },
      orderBy: [{ nama_lengkap: 'asc' }, { username: 'asc' }],
      take: limit,
    });
    const data: PeminjamPerpustakaanItem[] = rows.map((u) => {
      const jenjangAkses = u.user_jenjang_access.map((a) => a.unit_jenjang.kode_jenjang as Jenjang);
      const roles = [...new Set(u.user_roles.map((r) => r.role.nama_role as Role))];
      return {
        id_user: u.id,
        username: u.username,
        nama_lengkap: u.nama_lengkap,
        kode_jenjang: jenjangAkses[0] ?? null,
        jenjang_akses: jenjangAkses,
        roles,
        pinjaman_aktif: u._count.peminjaman_buku,
      };
    });
    return ok(data);
  }

  async daftarPeminjaman(q: ListPeminjamanQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const hariIni = hariIniWib();
    const tarif = tarifDendaHarian();
    const dan: Prisma.PeminjamanWhereInput[] = [];

    if (q.status === 'TERLAMBAT') {
      dan.push({ tgl_kembali: null, status_peminjaman: { in: ['DIPINJAM', 'TERLAMBAT'] }, tgl_wajib_kembali: { lt: hariIni } });
    } else if (q.status === 'DIPINJAM') {
      dan.push({ tgl_kembali: null, status_peminjaman: 'DIPINJAM' });
    } else if (q.status) {
      dan.push({ status_peminjaman: q.status });
    }
    if (q.terlambat === true) {
      dan.push({ tgl_kembali: null, status_peminjaman: { in: ['DIPINJAM', 'TERLAMBAT'] }, tgl_wajib_kembali: { lt: hariIni } });
    }
    if (q.jenjang) dan.push({ unit_jenjang: { kode_jenjang: q.jenjang } });
    if (q.id_peminjam) dan.push({ id_peminjam: q.id_peminjam });
    if (q.q) {
      dan.push({
        OR: [
          { peminjam: { nama_lengkap: { contains: q.q, mode: 'insensitive' } } },
          { peminjam: { username: { contains: q.q, mode: 'insensitive' } } },
          { eksemplar: { kode_eksemplar: { contains: q.q, mode: 'insensitive' } } },
          { eksemplar: { buku: { judul: { contains: q.q, mode: 'insensitive' } } } },
        ],
      });
    }

    const where: Prisma.PeminjamanWhereInput = dan.length ? { AND: dan } : {};
    const db = this.tenant.yayasan;
    const [rows, total] = await Promise.all([
      db.peminjaman.findMany({
        where,
        include: INCLUDE_PEMINJAMAN,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.peminjaman.count({ where }),
    ]);
    return paged(rows.map((r) => kePeminjaman(r, hariIni, tarif)), page, limit, total);
  }

  /** `GET /perpustakaan/peminjaman/saya` (SO-07): riwayat dan pinjaman aktif milik pengguna yang sedang login. */
  async peminjamanSaya(q: ListPeminjamanSayaQueryDto, user: AuthUser) {
    // Fail-closed: tanpa @Roles() karena rute tanpa X-Jenjang; PUSTAKAWAN murni dan DEVELOPER tidak mengakses Pinjaman Saya.
    const boleh = user.roles.some((r) => r.role !== 'PUSTAKAWAN' && r.role !== 'DEVELOPER');
    if (!boleh) {
      throw new ForbiddenException('Halaman Pinjaman Saya tidak tersedia untuk peran Anda');
    }
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const hariIni = hariIniWib();
    const tarif = tarifDendaHarian();
    const where: Prisma.PeminjamanWhereInput = {
      id_peminjam: user.sub,
      ...(q.status === 'TERLAMBAT'
        ? { tgl_kembali: null, status_peminjaman: { in: ['DIPINJAM', 'TERLAMBAT'] }, tgl_wajib_kembali: { lt: hariIni } }
        : q.status === 'DIPINJAM'
          ? { tgl_kembali: null, status_peminjaman: 'DIPINJAM' }
          : q.status
            ? { status_peminjaman: q.status }
            : {}),
    };
    const db = this.tenant.yayasan;
    const [rows, total] = await Promise.all([
      db.peminjaman.findMany({
        where,
        include: INCLUDE_PEMINJAMAN,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.peminjaman.count({ where }),
    ]);
    return paged(rows.map((r) => kePeminjaman(r, hariIni, tarif)), page, limit, total);
  }

  /** `GET /perpustakaan/bebas-pustaka/:id_user`: cek status bebas pustaka untuk syarat kelulusan/mutasi (S2). */
  async bebasPustaka(idUser: string) {
    const db = this.tenant.yayasan;
    const user = await db.user.findFirst({ where: { id: idUser, deleted_at: null }, select: { id: true, nama_lengkap: true } });
    if (!user) throw new NotFoundException('Pengguna tidak ditemukan');

    const hariIni = hariIniWib();
    const tarif = tarifDendaHarian();
    const aktif = await db.peminjaman.findMany({
      where: { id_peminjam: idUser, tgl_kembali: null, status_peminjaman: { in: ['DIPINJAM', 'TERLAMBAT'] } },
      select: { tgl_wajib_kembali: true },
    });

    let pinjamanTerlambat = 0;
    let totalEstimasiDenda = 0;
    for (const p of aktif) {
      const hari = hitungHariTerlambat(p.tgl_wajib_kembali, hariIni);
      if (hari > 0) {
        pinjamanTerlambat++;
        totalEstimasiDenda += hari * tarif;
      }
    }

    const data: BebasPustakaRingkasan = {
      id_user: user.id,
      nama_lengkap: user.nama_lengkap,
      bebas_pustaka: aktif.length === 0,
      pinjaman_aktif: aktif.length,
      pinjaman_terlambat: pinjamanTerlambat,
      total_estimasi_denda: totalEstimasiDenda,
    };
    return ok(data);
  }

  /**
   * `POST /perpustakaan/pinjam` (ADM-32): transaksi peminjaman dengan `FOR UPDATE` pada baris `eksemplar_buku`
   * sehingga dua petugas tidak bisa meminjamkan eksemplar fisik yang sama secara bersamaan.
   */
  async pinjam(dto: CreatePeminjamanDto, user: AuthUser, aktor: Aktor) {
    if (!dto.id_eksemplar && !dto.kode_eksemplar) {
      throw new BadRequestException([{ field: 'id_eksemplar', message: 'Kirim id_eksemplar atau kode_eksemplar' }]);
    }
    const hariIni = hariIniWib();
    const tarif = tarifDendaHarian();
    const tglWajib = dto.tgl_wajib_kembali
      ? parseTanggal(dto.tgl_wajib_kembali)
      : new Date(hariIni.getTime() + lamaPinjamHari() * MS_PER_HARI);
    if (!tglWajib) {
      throw new UnprocessableEntityException([{ field: 'tgl_wajib_kembali', message: 'tgl_wajib_kembali tidak valid' }]);
    }
    if (tglWajib < hariIni) {
      throw new UnprocessableEntityException([{ field: 'tgl_wajib_kembali', message: 'tgl_wajib_kembali tidak boleh sebelum hari ini' }]);
    }

    const row = await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const peminjam = await tx.user.findFirst({
        where: { id: dto.id_peminjam, deleted_at: null },
        include: { user_jenjang_access: { orderBy: [{ is_primary: 'desc' }], take: 1 } },
      });
      if (!peminjam) throw new NotFoundException('Akun peminjam tidak ditemukan');
      if (!peminjam.is_active) throw new UnprocessableEntityException('Akun peminjam tidak aktif');

      let idUnitJenjang: string | null = peminjam.user_jenjang_access[0]?.id_unit_jenjang ?? null;
      if (dto.kode_jenjang) {
        const unit = await tx.unitJenjang.findUnique({ where: { kode_jenjang: dto.kode_jenjang }, select: { id: true } });
        if (!unit) throw new UnprocessableEntityException([{ field: 'kode_jenjang', message: 'Unit jenjang tidak ditemukan' }]);
        idUnitJenjang = unit.id;
      }

      const [eks] = dto.id_eksemplar
        ? await tx.$queryRaw<{ id: string; status: string; kode_eksemplar: string }[]>`
            SELECT id, status, kode_eksemplar FROM schema_yayasan.eksemplar_buku
            WHERE id = ${dto.id_eksemplar}::uuid FOR UPDATE`
        : await tx.$queryRaw<{ id: string; status: string; kode_eksemplar: string }[]>`
            SELECT id, status, kode_eksemplar FROM schema_yayasan.eksemplar_buku
            WHERE kode_eksemplar = ${dto.kode_eksemplar!} FOR UPDATE`;
      if (!eks) throw new NotFoundException('Eksemplar buku tidak ditemukan');
      if (eks.status !== 'TERSEDIA') {
        throw new ConflictException(`Eksemplar "${eks.kode_eksemplar}" tidak tersedia untuk dipinjam (status: ${eks.status})`);
      }

      await tx.eksemplarBuku.update({ where: { id: eks.id }, data: { status: 'DIPINJAM' } });
      return tx.peminjaman.create({
        data: {
          id_peminjam: peminjam.id,
          id_unit_jenjang: idUnitJenjang,
          id_eksemplar: eks.id,
          id_petugas_pinjam: user.sub,
          tgl_pinjam: hariIni,
          tgl_wajib_kembali: tglWajib,
          status_peminjaman: 'DIPINJAM',
          catatan: dto.catatan ?? null,
        },
        include: INCLUDE_PEMINJAMAN,
      });
    });

    return ok(kePeminjaman(row, hariIni, tarif), 'Peminjaman buku berhasil dicatat');
  }

  /** `POST /perpustakaan/peminjaman/:id/kembali` (ADM-32): mencatat pengembalian, menghitung denda keterlambatan, dan memulihkan stok. */
  async kembali(id: string, dto: KembalikanPeminjamanDto, user: AuthUser, aktor: Aktor) {
    const hariIni = hariIniWib();
    const tarif = tarifDendaHarian();

    const row = await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string; id_eksemplar: string; tgl_wajib_kembali: Date; tgl_kembali: Date | null; status_peminjaman: string }[]>`
        SELECT id, id_eksemplar, tgl_wajib_kembali, tgl_kembali, status_peminjaman FROM schema_yayasan.peminjaman
        WHERE id = ${id}::uuid FOR UPDATE`;
      if (!locked) throw new NotFoundException('Data peminjaman tidak ditemukan');
      if (locked.tgl_kembali != null || locked.status_peminjaman === 'DIKEMBALIKAN' || locked.status_peminjaman === 'HILANG') {
        throw new ConflictException(`Peminjaman ini sudah selesai (status: ${locked.status_peminjaman})`);
      }

      const hariTerlambat = hitungHariTerlambat(locked.tgl_wajib_kembali, hariIni);
      const denda = hariTerlambat * tarif;
      const kondisiBaru = dto.kondisi;
      const statusEksemplarBaru: StatusEksemplar =
        kondisiBaru === 'HILANG' ? 'HILANG' : kondisiBaru === 'RUSAK_BERAT' ? 'RUSAK' : 'TERSEDIA';
      const statusPeminjamanBaru: StatusPeminjaman = kondisiBaru === 'HILANG' ? 'HILANG' : 'DIKEMBALIKAN';

      await tx.eksemplarBuku.update({
        where: { id: locked.id_eksemplar },
        data: { status: statusEksemplarBaru, ...(kondisiBaru ? { kondisi: kondisiBaru } : {}) },
      });

      return tx.peminjaman.update({
        where: { id },
        data: {
          tgl_kembali: hariIni,
          status_peminjaman: statusPeminjamanBaru,
          denda,
          id_petugas_kembali: user.sub,
          ...(dto.catatan !== undefined ? { catatan: dto.catatan } : {}),
        },
        include: INCLUDE_PEMINJAMAN,
      });
    });

    const item = kePeminjaman(row, hariIni, tarif);
    const hasil: HasilKembaliPeminjaman = { ...item, tarif_denda_harian: tarif };
    const pesan =
      item.hari_terlambat > 0
        ? `Buku dikembalikan (terlambat ${item.hari_terlambat} hari · denda Rp ${item.denda.toLocaleString('id-ID')})`
        : 'Buku berhasil dikembalikan tepat waktu';
    return ok(hasil, pesan);
  }
}
