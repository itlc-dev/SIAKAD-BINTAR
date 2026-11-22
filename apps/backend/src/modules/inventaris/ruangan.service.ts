import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Ruangan } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreateRuanganDto, ListRuanganQueryDto, UpdateRuanganDto } from './ruangan.dto';

type Baris = Prisma.RuanganGetPayload<object>;

const keRuangan = (r: Baris): Ruangan => ({
  id: r.id,
  kode_ruangan: r.kode_ruangan,
  nama_ruangan: r.nama_ruangan,
  jenis_ruangan: r.jenis_ruangan,
  kapasitas: r.kapasitas,
  lantai: r.lantai,
  kondisi: r.kondisi as Ruangan['kondisi'],
  keterangan_kondisi: r.keterangan_kondisi,
  created_at: r.created_at.toISOString(),
  updated_at: r.updated_at.toISOString(),
});

const PESAN_KODE_GANDA = 'Kode ruangan sudah dipakai';

@Injectable()
export class RuanganService {
  constructor(private readonly tenant: TenantPrisma) {}

  /** `ruangan` tanpa RLS, jadi bacaan boleh lewat `tenant.db` (CLAUDE.md §2.4). */
  async list(q: ListRuanganQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.RuanganWhereInput = {
      ...(q.jenis_ruangan ? { jenis_ruangan: { equals: q.jenis_ruangan, mode: 'insensitive' } } : {}),
      ...(q.q
        ? { OR: [{ kode_ruangan: { contains: q.q, mode: 'insensitive' } }, { nama_ruangan: { contains: q.q, mode: 'insensitive' } }] }
        : {}),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.ruangan.findMany({ where, orderBy: [{ kode_ruangan: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.ruangan.count({ where }),
    ]);
    return paged(rows.map(keRuangan), page, limit, total);
  }

  async create(dto: CreateRuanganDto, aktor: Aktor) {
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        // Pemeriksaan di depan memberi pesan jelas; unique index tetap penjaga terakhir bila ada balapan.
        if (await tx.ruangan.findFirst({ where: { kode_ruangan: dto.kode_ruangan }, select: { id: true } })) {
          throw new ConflictException(PESAN_KODE_GANDA);
        }
        return tx.ruangan.create({
          data: {
            kode_ruangan: dto.kode_ruangan,
            nama_ruangan: dto.nama_ruangan,
            jenis_ruangan: dto.jenis_ruangan ?? null,
            kapasitas: dto.kapasitas ?? null,
            lantai: dto.lantai ?? null,
            kondisi: dto.kondisi ?? null,
            keterangan_kondisi: dto.keterangan_kondisi ?? null,
          },
        });
      });
      return ok(keRuangan(row), 'Ruangan dibuat');
    } catch (e) {
      // Transaksi yang gagal sudah di-rollback; P2002 saat balapan dijawab sama seperti pemeriksaan di depan.
      if ((e as { code?: string })?.code === 'P2002') throw new ConflictException(PESAN_KODE_GANDA);
      throw e;
    }
  }

  /** BUG-088: ubah ruangan. Kode tetap unik per jenjang (409). */
  async ubah(id: string, dto: UpdateRuanganDto, aktor: Aktor) {
    if (Object.values(dto).every((v) => v === undefined)) throw new BadRequestException('Tidak ada yang diubah');
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        if (!(await tx.ruangan.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Ruangan tidak ditemukan');
        if (dto.kode_ruangan !== undefined && (await tx.ruangan.findFirst({ where: { kode_ruangan: dto.kode_ruangan, id: { not: id } }, select: { id: true } }))) {
          throw new ConflictException(PESAN_KODE_GANDA);
        }
        return tx.ruangan.update({
          where: { id },
          data: {
            ...(dto.kode_ruangan !== undefined && { kode_ruangan: dto.kode_ruangan }),
            ...(dto.nama_ruangan !== undefined && { nama_ruangan: dto.nama_ruangan }),
            ...(dto.jenis_ruangan !== undefined && { jenis_ruangan: dto.jenis_ruangan }),
            ...(dto.kapasitas !== undefined && { kapasitas: dto.kapasitas }),
            ...(dto.lantai !== undefined && { lantai: dto.lantai }),
            ...(dto.kondisi !== undefined && { kondisi: dto.kondisi }),
            ...(dto.keterangan_kondisi !== undefined && { keterangan_kondisi: dto.keterangan_kondisi }),
          },
        });
      });
      return ok(keRuangan(row), 'Ruangan diperbarui');
    } catch (e) {
      if ((e as { code?: string })?.code === 'P2002') throw new ConflictException(PESAN_KODE_GANDA);
      throw e;
    }
  }

  /** BUG-088: hapus ruangan. Ditolak 409 dengan rincian bila masih dipakai (kelas, rombel, aset, jadwal pelajaran, ruang ujian). */
  async hapus(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.ruangan.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Ruangan tidak ditemukan');
      const pakai = {
        kelas: await tx.kelas.count({ where: { id_ruangan: id } }),
        rombel: await tx.rombel.count({ where: { id_ruangan: id } }),
        aset: await tx.inventarisAset.count({ where: { id_ruangan: id } }),
        jadwal: await tx.jadwalPelajaran.count({ where: { id_ruangan: id } }),
        'ruang ujian': await tx.ruangUjian.count({ where: { id_ruangan: id } }),
      };
      const dipakai = Object.entries(pakai).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`);
      if (dipakai.length) throw new ConflictException(`Ruangan masih dipakai: ${dipakai.join(', ')}. Lepaskan dulu sebelum menghapus`);
      await tx.ruangan.delete({ where: { id } });
    });
    return ok(null, 'Ruangan dihapus');
  }
}
