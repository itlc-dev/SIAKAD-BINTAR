import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { KategoriAset } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreateKategoriAsetDto, ListKategoriAsetQueryDto, UpdateKategoriAsetDto } from './kategori.dto';

type Baris = Prisma.KategoriAsetGetPayload<object>;

const keKategori = (k: Baris): KategoriAset => ({
  id: k.id,
  kode_kategori: k.kode_kategori,
  nama_kategori: k.nama_kategori,
  created_at: k.created_at.toISOString(),
});

const PESAN_KODE_GANDA = 'Kode kategori sudah dipakai';

@Injectable()
export class KategoriAsetService {
  constructor(private readonly tenant: TenantPrisma) {}

  /** `kategori_aset` tanpa RLS, jadi bacaan boleh lewat `tenant.db` (CLAUDE.md §2.4). */
  async list(q: ListKategoriAsetQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.KategoriAsetWhereInput = q.q
      ? { OR: [{ kode_kategori: { contains: q.q, mode: 'insensitive' } }, { nama_kategori: { contains: q.q, mode: 'insensitive' } }] }
      : {};
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.kategoriAset.findMany({ where, orderBy: [{ kode_kategori: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.kategoriAset.count({ where }),
    ]);
    return paged(rows.map(keKategori), page, limit, total);
  }

  async create(dto: CreateKategoriAsetDto, aktor: Aktor) {
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        // Pemeriksaan di depan memberi pesan jelas; unique index tetap penjaga terakhir bila ada balapan.
        if (await tx.kategoriAset.findFirst({ where: { kode_kategori: dto.kode_kategori }, select: { id: true } })) {
          throw new ConflictException(PESAN_KODE_GANDA);
        }
        return tx.kategoriAset.create({ data: { kode_kategori: dto.kode_kategori, nama_kategori: dto.nama_kategori } });
      });
      return ok(keKategori(row), 'Kategori aset dibuat');
    } catch (e) {
      if ((e as { code?: string })?.code === 'P2002') throw new ConflictException(PESAN_KODE_GANDA);
      throw e;
    }
  }

  /** BUG-088: ubah kategori. Kode tetap unik per jenjang (409). */
  async ubah(id: string, dto: UpdateKategoriAsetDto, aktor: Aktor) {
    if (dto.kode_kategori === undefined && dto.nama_kategori === undefined) throw new BadRequestException('Tidak ada yang diubah');
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        if (!(await tx.kategoriAset.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Kategori aset tidak ditemukan');
        if (dto.kode_kategori !== undefined && (await tx.kategoriAset.findFirst({ where: { kode_kategori: dto.kode_kategori, id: { not: id } }, select: { id: true } }))) {
          throw new ConflictException(PESAN_KODE_GANDA);
        }
        return tx.kategoriAset.update({
          where: { id },
          data: {
            ...(dto.kode_kategori !== undefined && { kode_kategori: dto.kode_kategori }),
            ...(dto.nama_kategori !== undefined && { nama_kategori: dto.nama_kategori }),
          },
        });
      });
      return ok(keKategori(row), 'Kategori aset diperbarui');
    } catch (e) {
      if ((e as { code?: string })?.code === 'P2002') throw new ConflictException(PESAN_KODE_GANDA);
      throw e;
    }
  }

  /** BUG-088: hapus kategori. Aset (termasuk yang dihapus lunak) menahan penghapusan karena FK Restrict, jadi dijawab 409. */
  async hapus(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.kategoriAset.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Kategori aset tidak ditemukan');
      const aset = await tx.inventarisAset.count({ where: { id_kategori: id } });
      if (aset > 0) throw new ConflictException(`Kategori masih dipakai ${aset} aset. Pindahkan atau hapus asetnya dulu`);
      await tx.kategoriAset.delete({ where: { id } });
    });
    return ok(null, 'Kategori aset dihapus');
  }
}
