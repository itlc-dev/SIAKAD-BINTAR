import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import type { CmsUserMe, PosItem, StatusKonten, TipePos } from '@bintar-cms/types';
import { buatSlug } from '../../common/utils/slug';
import { PrismaService } from '../../prisma/prisma.service';
import { PublikasiService } from '../publikasi/publikasi.service';
import type { CreatePosDto, PosQueryDto, UpdatePosDto } from './pos.dto';

@Injectable()
export class PosService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly publikasi?: PublikasiService,
  ) { }

  private mapRow(row: {
    id: string;
    slug: string;
    tipe: string;
    judul: string;
    ringkasan: string;
    isi: string;
    penulis: string;
    waktu_baca: string | null;
    sampul_url: string | null;
    disematkan: boolean;
    berlaku_sampai: Date | null;
    status: string;
    published_at: Date | null;
    id_penulis_user: string | null;
    created_at: Date;
    updated_at: Date;
  }): PosItem {
    return {
      ...row,
      tipe: row.tipe as TipePos,
      status: row.status as StatusKonten,
      berlaku_sampai: row.berlaku_sampai ? row.berlaku_sampai.toISOString().slice(0, 10) : null,
      published_at: row.published_at ? row.published_at.toISOString() : null,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    };
  }

  private async slugUnik(kandidat: string, ignoreId?: string): Promise<string> {
    let slug = buatSlug(kandidat);
    let suffix = 1;
    while (true) {
      const ada = await this.prisma.pos.findUnique({ where: { slug }, select: { id: true } });
      if (!ada || ada.id === ignoreId) return slug;
      suffix += 1;
      slug = `${buatSlug(kandidat).slice(0, 130)}-${suffix}`;
    }
  }

  async daftar(q: PosQueryDto): Promise<{ items: PosItem[]; total: number }> {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Record<string, unknown> = { deleted_at: null };
    if (q.tipe) where.tipe = q.tipe;
    if (q.status) where.status = q.status;
    if (q.q?.trim()) {
      const cari = q.q.trim();
      where.OR = [
        { judul: { contains: cari, mode: 'insensitive' } },
        { ringkasan: { contains: cari, mode: 'insensitive' } },
        { penulis: { contains: cari, mode: 'insensitive' } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.pos.findMany({
        where,
        orderBy: [{ disematkan: 'desc' }, { published_at: 'desc' }, { created_at: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.pos.count({ where }),
    ]);

    return { items: rows.map((r) => this.mapRow(r)), total };
  }

  async detail(id: string): Promise<PosItem> {
    const row = await this.prisma.pos.findFirst({ where: { id, deleted_at: null } });
    if (!row) throw new NotFoundException('Pos tidak ditemukan');
    return this.mapRow(row);
  }

  async buat(dto: CreatePosDto, actor: CmsUserMe): Promise<PosItem> {
    const slug = await this.slugUnik(dto.slug?.trim() || dto.judul);
    const status = dto.status ?? 'DRAFT';
    const [created] = await this.prisma.$transaction([
      this.prisma.pos.create({
        data: {
          slug,
          tipe: dto.tipe,
          judul: dto.judul.trim(),
          ringkasan: dto.ringkasan.trim(),
          isi: dto.isi,
          penulis: dto.penulis.trim(),
          waktu_baca: dto.waktu_baca ?? null,
          sampul_url: dto.sampul_url ?? null,
          disematkan: dto.tipe === 'PENGUMUMAN' ? Boolean(dto.disematkan) : false,
          berlaku_sampai: dto.berlaku_sampai ? new Date(`${dto.berlaku_sampai.slice(0, 10)}T00:00:00.000Z`) : null,
          status,
          published_at: status === 'TERBIT' ? new Date() : null,
          id_penulis_user: actor.id,
        },
      }),
      this.prisma.pengaturanSekolah.updateMany({ where: { id: 1 }, data: { perlu_publikasi: true } }),
    ]);
    await this.publikasi?.publikasiOtomatis(actor);
    return this.mapRow(created);
  }

  async ubah(id: string, dto: UpdatePosDto, actor?: CmsUserMe): Promise<PosItem> {
    const existing = await this.prisma.pos.findFirst({ where: { id, deleted_at: null } });
    if (!existing) throw new NotFoundException('Pos tidak ditemukan');

    const data: Record<string, unknown> = {};
    if (dto.slug !== undefined) data.slug = await this.slugUnik(dto.slug.trim() || existing.judul, id);
    if (dto.tipe !== undefined) data.tipe = dto.tipe;
    if (dto.judul !== undefined) data.judul = dto.judul.trim();
    if (dto.ringkasan !== undefined) data.ringkasan = dto.ringkasan.trim();
    if (dto.isi !== undefined) data.isi = dto.isi;
    if (dto.penulis !== undefined) data.penulis = dto.penulis.trim();
    if (dto.waktu_baca !== undefined) data.waktu_baca = dto.waktu_baca;
    if (dto.sampul_url !== undefined) data.sampul_url = dto.sampul_url;
    if (dto.disematkan !== undefined) data.disematkan = dto.disematkan;
    if (dto.berlaku_sampai !== undefined) {
      data.berlaku_sampai = dto.berlaku_sampai
        ? new Date(`${dto.berlaku_sampai.slice(0, 10)}T00:00:00.000Z`)
        : null;
    }
    if (dto.status !== undefined) {
      data.status = dto.status;
      if (dto.status === 'TERBIT' && !existing.published_at) {
        data.published_at = new Date();
      }
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.pos.update({ where: { id }, data }),
      this.prisma.pengaturanSekolah.updateMany({ where: { id: 1 }, data: { perlu_publikasi: true } }),
    ]);
    await this.publikasi?.publikasiOtomatis(actor);
    return this.mapRow(updated);
  }

  async hapus(id: string, actor?: CmsUserMe): Promise<void> {
    const existing = await this.prisma.pos.findFirst({ where: { id, deleted_at: null } });
    if (!existing) throw new NotFoundException('Pos tidak ditemukan');
    await this.prisma.$transaction([
      this.prisma.pos.update({ where: { id }, data: { deleted_at: new Date(), status: 'ARSIP' } }),
      this.prisma.pengaturanSekolah.updateMany({ where: { id: 1 }, data: { perlu_publikasi: true } }),
    ]);
    await this.publikasi?.publikasiOtomatis(actor);
  }
}
