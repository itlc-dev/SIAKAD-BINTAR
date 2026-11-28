import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { TemplateKelas } from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreateTemplateKelasDto, ListTemplateKelasQueryDto, UpdateTemplateKelasDto } from './kelas.dto';
import { bentrokUnik } from './tanggal';

type Baris = Prisma.TemplateKelasGetPayload<object>;

const keTemplate = (t: Baris): TemplateKelas => ({
  id: t.id,
  nama_template: t.nama_template,
  urutan: t.urutan,
  is_active: t.is_active,
  created_at: t.created_at.toISOString(),
  updated_at: t.updated_at.toISOString(),
});

/**
 * Pengelolaan template akhiran/paralel nama kelas per jenjang (ADM-11).
 * Menghapus atau menonaktifkan template tidak mengubah `kelas.nama_kelas` yang sudah ada.
 */
@Injectable()
export class TemplateKelasService {
  constructor(private readonly tenant: TenantPrisma) {}

  async list(q: ListTemplateKelasQueryDto) {
    const where: Prisma.TemplateKelasWhereInput = q.is_active === undefined ? {} : { is_active: q.is_active };
    const rows = await this.tenant.db.templateKelas.findMany({
      where,
      orderBy: [{ urutan: 'asc' }, { nama_template: 'asc' }],
    });
    return ok(rows.map(keTemplate));
  }

  async buat(dto: CreateTemplateKelasDto, aktor: Aktor) {
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        const ada = await tx.templateKelas.findFirst({
          where: { nama_template: { equals: dto.nama_template, mode: 'insensitive' } },
          select: { id: true },
        });
        if (ada) throw new ConflictException('Template kelas dengan nama tersebut sudah ada');
        return tx.templateKelas.create({
          data: { nama_template: dto.nama_template, urutan: dto.urutan ?? 0 },
        });
      });
      return ok(keTemplate(row), 'Template kelas dibuat');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('Template kelas dengan nama tersebut sudah ada');
      throw e;
    }
  }

  async ubah(id: string, dto: UpdateTemplateKelasDto, aktor: Aktor) {
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        const lama = await tx.templateKelas.findUnique({ where: { id } });
        if (!lama) throw new NotFoundException('Template kelas tidak ditemukan');
        if (dto.nama_template && dto.nama_template.toLowerCase() !== lama.nama_template.toLowerCase()) {
          const bentrok = await tx.templateKelas.findFirst({
            where: { nama_template: { equals: dto.nama_template, mode: 'insensitive' }, id: { not: id } },
            select: { id: true },
          });
          if (bentrok) throw new ConflictException('Template kelas dengan nama tersebut sudah ada');
        }
        return tx.templateKelas.update({
          where: { id },
          data: {
            ...(dto.nama_template !== undefined ? { nama_template: dto.nama_template } : {}),
            ...(dto.urutan !== undefined ? { urutan: dto.urutan } : {}),
            ...(dto.is_active !== undefined ? { is_active: dto.is_active } : {}),
          },
        });
      });
      return ok(keTemplate(row), 'Template kelas diperbarui');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('Template kelas dengan nama tersebut sudah ada');
      throw e;
    }
  }

  async hapus(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.templateKelas.findUnique({ where: { id }, select: { id: true } }))) {
        throw new NotFoundException('Template kelas tidak ditemukan');
      }
      await tx.templateKelas.delete({ where: { id } });
    });
    return ok(null, 'Template kelas dihapus');
  }
}
