import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { JENJANG_SLUG_LIST, type CmsUserMe, type FasilitasItem, type JenjangSlug } from '@bintar-cms/types';
import { PrismaService } from '../../prisma/prisma.service';
import { PublikasiService } from '../publikasi/publikasi.service';
import type { CreateFasilitasDto, FasilitasQueryDto, UpdateFasilitasDto } from './fasilitas.dto';

@Injectable()
export class FasilitasService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly publikasi?: PublikasiService,
  ) {}

  private mapRow(row: {
    id: string;
    judul: string;
    gambar_url: string | null;
    jenjang_slugs: string[];
    urutan: number;
    aktif: boolean;
    created_at: Date;
    updated_at: Date;
  }): FasilitasItem {
    return {
      ...row,
      jenjang_slugs: row.jenjang_slugs as JenjangSlug[],
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    };
  }

  async daftar(q: FasilitasQueryDto): Promise<{ items: FasilitasItem[]; total: number }> {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Record<string, unknown> = { deleted_at: null };
    if (q.slug_jenjang) where.jenjang_slugs = { has: q.slug_jenjang };
    if (q.aktif !== undefined) where.aktif = q.aktif;
    if (q.q?.trim()) {
      where.judul = { contains: q.q.trim(), mode: 'insensitive' };
    }

    const [rows, total] = await Promise.all([
      this.prisma.fasilitas.findMany({
        where,
        orderBy: [{ urutan: 'asc' }, { created_at: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.fasilitas.count({ where }),
    ]);
    return { items: rows.map((r) => this.mapRow(r)), total };
  }

  async buat(dto: CreateFasilitasDto, actor?: CmsUserMe): Promise<FasilitasItem> {
    const [created] = await this.prisma.$transaction([
      this.prisma.fasilitas.create({
        data: {
          judul: dto.judul.trim(),
          gambar_url: dto.gambar_url ?? null,
          jenjang_slugs: [...JENJANG_SLUG_LIST],
          urutan: dto.urutan ?? 0,
          aktif: dto.aktif ?? true,
        },
      }),
      this.prisma.pengaturanSekolah.updateMany({ where: { id: 1 }, data: { perlu_publikasi: true } }),
    ]);
    await this.publikasi?.publikasiOtomatis(actor);
    return this.mapRow(created);
  }

  async ubah(id: string, dto: UpdateFasilitasDto, actor?: CmsUserMe): Promise<FasilitasItem> {
    const existing = await this.prisma.fasilitas.findFirst({ where: { id, deleted_at: null } });
    if (!existing) throw new NotFoundException('Fasilitas tidak ditemukan');

    const data: Record<string, unknown> = { jenjang_slugs: [...JENJANG_SLUG_LIST] };
    if (dto.judul !== undefined) data.judul = dto.judul.trim();
    if (dto.gambar_url !== undefined) data.gambar_url = dto.gambar_url;
    if (dto.urutan !== undefined) data.urutan = dto.urutan;
    if (dto.aktif !== undefined) data.aktif = dto.aktif;

    const [updated] = await this.prisma.$transaction([
      this.prisma.fasilitas.update({ where: { id }, data }),
      this.prisma.pengaturanSekolah.updateMany({ where: { id: 1 }, data: { perlu_publikasi: true } }),
    ]);
    await this.publikasi?.publikasiOtomatis(actor);
    return this.mapRow(updated);
  }

  async hapus(id: string, actor?: CmsUserMe): Promise<void> {
    const existing = await this.prisma.fasilitas.findFirst({ where: { id, deleted_at: null } });
    if (!existing) throw new NotFoundException('Fasilitas tidak ditemukan');
    await this.prisma.$transaction([
      this.prisma.fasilitas.update({ where: { id }, data: { deleted_at: new Date(), aktif: false } }),
      this.prisma.pengaturanSekolah.updateMany({ where: { id: 1 }, data: { perlu_publikasi: true } }),
    ]);
    await this.publikasi?.publikasiOtomatis(actor);
  }
}
