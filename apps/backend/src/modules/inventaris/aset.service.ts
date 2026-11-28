import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Aset } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreateAsetDto, ListAsetQueryDto, UpdateAsetDto } from './aset.dto';

const SERTAKAN = {
  kategori: { select: { id: true, kode_kategori: true, nama_kategori: true } },
  ruangan: { select: { id: true, kode_ruangan: true, nama_ruangan: true } },
} satisfies Prisma.InventarisAsetInclude;

type Baris = Prisma.InventarisAsetGetPayload<{ include: typeof SERTAKAN }>;

const keAset = (a: Baris): Aset => ({
  id: a.id,
  kode_aset: a.kode_aset,
  nama_aset: a.nama_aset,
  id_kategori: a.id_kategori,
  kategori: a.kategori,
  id_ruangan: a.id_ruangan,
  ruangan: a.ruangan,
  merk: a.merk,
  tahun_perolehan: a.tahun_perolehan,
  harga_perolehan: a.harga_perolehan === null ? null : a.harga_perolehan.toNumber(),
  sumber_dana: a.sumber_dana,
  kondisi: a.kondisi,
  status: a.status,
  catatan: a.catatan,
  created_at: a.created_at.toISOString(),
  updated_at: a.updated_at.toISOString(),
});

const PESAN_KODE_GANDA = 'Kode aset sudah dipakai';
const PESAN_TIDAK_ADA = 'Aset tidak ditemukan';

const bentrokUnik = (e: unknown) => (e as { code?: string })?.code === 'P2002';

@Injectable()
export class AsetService {
  constructor(private readonly tenant: TenantPrisma) {}

  /** `inventaris_aset` tanpa RLS, jadi bacaan boleh lewat `tenant.db`. Aset yang sudah dihapus (soft delete) tidak ikut. */
  async list(q: ListAsetQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.InventarisAsetWhereInput = {
      deleted_at: null,
      ...(q.id_kategori ? { id_kategori: q.id_kategori } : {}),
      ...(q.id_ruangan ? { id_ruangan: q.id_ruangan } : {}),
      ...(q.kondisi ? { kondisi: { equals: q.kondisi, mode: 'insensitive' } } : {}),
      ...(q.status ? { status: { equals: q.status, mode: 'insensitive' } } : {}),
      ...(q.q
        ? { OR: [{ kode_aset: { contains: q.q, mode: 'insensitive' } }, { nama_aset: { contains: q.q, mode: 'insensitive' } }] }
        : {}),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.inventarisAset.findMany({ where, include: SERTAKAN, orderBy: [{ kode_aset: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.inventarisAset.count({ where }),
    ]);
    return paged(rows.map(keAset), page, limit, total);
  }

  async get(id: string) {
    const row = await this.tenant.db.inventarisAset.findFirst({ where: { id, deleted_at: null }, include: SERTAKAN });
    if (!row) throw new NotFoundException(PESAN_TIDAK_ADA);
    return ok(keAset(row));
  }

  async create(dto: CreateAsetDto, aktor: Aktor) {
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        await this.pastikanKategoriDanRuangan(tx, dto.id_kategori, dto.id_ruangan);
        // KEP-04: kode unik hanya di antara aset yang belum dihapus, jadi findFirst (bukan findUnique).
        if (await tx.inventarisAset.findFirst({ where: { kode_aset: dto.kode_aset, deleted_at: null }, select: { id: true } })) {
          throw new ConflictException(PESAN_KODE_GANDA);
        }
        return tx.inventarisAset.create({
          data: {
            kode_aset: dto.kode_aset,
            nama_aset: dto.nama_aset,
            id_kategori: dto.id_kategori,
            id_ruangan: dto.id_ruangan ?? null,
            merk: dto.merk ?? null,
            tahun_perolehan: dto.tahun_perolehan ?? null,
            harga_perolehan: dto.harga_perolehan ?? null,
            sumber_dana: dto.sumber_dana ?? null,
            // Bila tidak dikirim, bawaan kolom (BAIK, AKTIF) yang berlaku.
            ...(dto.kondisi ? { kondisi: dto.kondisi } : {}),
            ...(dto.status ? { status: dto.status } : {}),
            catatan: dto.catatan ?? null,
          },
          include: SERTAKAN,
        });
      });
      return ok(keAset(row), 'Aset dibuat');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException(PESAN_KODE_GANDA);
      throw e;
    }
  }

  async update(id: string, dto: UpdateAsetDto, aktor: Aktor) {
    const data: Prisma.InventarisAsetUncheckedUpdateInput = {
      ...(dto.kode_aset !== undefined ? { kode_aset: dto.kode_aset } : {}),
      ...(dto.nama_aset !== undefined ? { nama_aset: dto.nama_aset } : {}),
      ...(dto.id_kategori !== undefined ? { id_kategori: dto.id_kategori } : {}),
      ...(dto.id_ruangan !== undefined ? { id_ruangan: dto.id_ruangan } : {}),
      ...(dto.merk !== undefined ? { merk: dto.merk } : {}),
      ...(dto.tahun_perolehan !== undefined ? { tahun_perolehan: dto.tahun_perolehan } : {}),
      ...(dto.harga_perolehan !== undefined ? { harga_perolehan: dto.harga_perolehan } : {}),
      ...(dto.sumber_dana !== undefined ? { sumber_dana: dto.sumber_dana } : {}),
      ...(dto.kondisi !== undefined ? { kondisi: dto.kondisi } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.catatan !== undefined ? { catatan: dto.catatan } : {}),
    };
    if (Object.keys(data).length === 0) throw new BadRequestException('Tidak ada field yang diubah');
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        const ada = await tx.inventarisAset.findFirst({ where: { id, deleted_at: null }, select: { id: true } });
        if (!ada) throw new NotFoundException(PESAN_TIDAK_ADA);
        await this.pastikanKategoriDanRuangan(tx, dto.id_kategori, dto.id_ruangan ?? undefined);
        if (dto.kode_aset !== undefined) {
          const kembar = await tx.inventarisAset.findFirst({
            where: { kode_aset: dto.kode_aset, deleted_at: null, NOT: { id } },
            select: { id: true },
          });
          if (kembar) throw new ConflictException(PESAN_KODE_GANDA);
        }
        return tx.inventarisAset.update({ where: { id }, data, include: SERTAKAN });
      });
      return ok(keAset(row), 'Aset diperbarui');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException(PESAN_KODE_GANDA);
      throw e;
    }
  }

  /** Soft delete. Riwayat pemeliharaan tetap tersimpan. Menghapus dua kali dijawab 404. */
  async remove(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      const n = await tx.inventarisAset.updateMany({ where: { id, deleted_at: null }, data: { deleted_at: new Date() } });
      if (n.count !== 1) throw new NotFoundException(PESAN_TIDAK_ADA);
    });
    return ok(null, 'Aset dihapus');
  }

  /** Kategori dan ruangan yang tidak ada dijawab 422 berbahasa Indonesia, bukan galat FK mentah. */
  private async pastikanKategoriDanRuangan(tx: Prisma.TransactionClient, idKategori?: string, idRuangan?: string) {
    if (idKategori && !(await tx.kategoriAset.findFirst({ where: { id: idKategori }, select: { id: true } }))) {
      throw new UnprocessableEntityException('Kategori aset tidak ditemukan');
    }
    if (idRuangan && !(await tx.ruangan.findFirst({ where: { id: idRuangan }, select: { id: true } }))) {
      throw new UnprocessableEntityException('Ruangan tidak ditemukan');
    }
  }
}
