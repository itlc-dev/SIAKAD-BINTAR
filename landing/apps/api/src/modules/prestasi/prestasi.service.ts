import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import type { CmsUserMe, JenjangSlug, PrestasiItem, StatusKonten, TingkatPrestasi } from '@bintar-cms/types';
import { PrismaService } from '../../prisma/prisma.service';
import { PublikasiService } from '../publikasi/publikasi.service';
import type { CreatePrestasiDto, PrestasiQueryDto, UpdatePrestasiDto } from './prestasi.dto';

const KODE_BY_SLUG: Record<JenjangSlug, string> = {
  sd: 'SD',
  smp: 'SMP',
  mts: 'MTs',
  sma: 'SMA',
  'smk-tr': 'SMK-TR',
  'smk-bm': 'SMK-BM',
};

@Injectable()
export class PrestasiService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly publikasi?: PublikasiService,
  ) {}

  private mapRow(row: {
    id: string;
    judul: string;
    nama_peraih: string;
    slug_jenjang: string;
    kode_jenjang: string;
    tingkat: string;
    tahun: number;
    tanggal: Date | null;
    ringkasan: string;
    foto_url: string | null;
    status: string;
    created_at: Date;
    updated_at: Date;
  }): PrestasiItem {
    return {
      ...row,
      slug_jenjang: row.slug_jenjang as JenjangSlug,
      tingkat: row.tingkat as TingkatPrestasi,
      status: row.status as StatusKonten,
      tanggal: row.tanggal ? row.tanggal.toISOString().slice(0, 10) : null,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    };
  }

  async daftar(q: PrestasiQueryDto): Promise<{ items: PrestasiItem[]; total: number }> {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Record<string, unknown> = { deleted_at: null };
    if (q.slug_jenjang) where.slug_jenjang = q.slug_jenjang;
    if (q.tingkat) where.tingkat = q.tingkat;
    if (q.status) where.status = q.status;
    if (q.q?.trim()) {
      const cari = q.q.trim();
      where.OR = [
        { judul: { contains: cari, mode: 'insensitive' } },
        { nama_peraih: { contains: cari, mode: 'insensitive' } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.prestasi.findMany({
        where,
        orderBy: [{ tahun: 'desc' }, { created_at: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.prestasi.count({ where }),
    ]);
    return { items: rows.map((r) => this.mapRow(r)), total };
  }

  async buat(dto: CreatePrestasiDto, actor?: CmsUserMe): Promise<PrestasiItem> {
    const [created] = await this.prisma.$transaction([
      this.prisma.prestasi.create({
        data: {
          judul: dto.judul.trim(),
          nama_peraih: dto.nama_peraih.trim(),
          slug_jenjang: dto.slug_jenjang,
          kode_jenjang: KODE_BY_SLUG[dto.slug_jenjang],
          tingkat: dto.tingkat,
          tahun: dto.tahun,
          tanggal: dto.tanggal ? new Date(`${dto.tanggal.slice(0, 10)}T00:00:00.000Z`) : null,
          ringkasan: dto.ringkasan?.trim() ?? '',
          foto_url: dto.foto_url ?? null,
          status: dto.status ?? 'TERBIT',
        },
      }),
      this.prisma.pengaturanSekolah.updateMany({ where: { id: 1 }, data: { perlu_publikasi: true } }),
    ]);
    await this.publikasi?.publikasiOtomatis(actor);
    return this.mapRow(created);
  }

  async ubah(id: string, dto: UpdatePrestasiDto, actor?: CmsUserMe): Promise<PrestasiItem> {
    const existing = await this.prisma.prestasi.findFirst({ where: { id, deleted_at: null } });
    if (!existing) throw new NotFoundException('Prestasi tidak ditemukan');

    const data: Record<string, unknown> = {};
    if (dto.judul !== undefined) data.judul = dto.judul.trim();
    if (dto.nama_peraih !== undefined) data.nama_peraih = dto.nama_peraih.trim();
    if (dto.slug_jenjang !== undefined) {
      data.slug_jenjang = dto.slug_jenjang;
      data.kode_jenjang = KODE_BY_SLUG[dto.slug_jenjang];
    }
    if (dto.tingkat !== undefined) data.tingkat = dto.tingkat;
    if (dto.tahun !== undefined) data.tahun = dto.tahun;
    if (dto.tanggal !== undefined) {
      data.tanggal = dto.tanggal ? new Date(`${dto.tanggal.slice(0, 10)}T00:00:00.000Z`) : null;
    }
    if (dto.ringkasan !== undefined) data.ringkasan = dto.ringkasan.trim();
    if (dto.foto_url !== undefined) data.foto_url = dto.foto_url;
    if (dto.status !== undefined) data.status = dto.status;

    const [updated] = await this.prisma.$transaction([
      this.prisma.prestasi.update({ where: { id }, data }),
      this.prisma.pengaturanSekolah.updateMany({ where: { id: 1 }, data: { perlu_publikasi: true } }),
    ]);
    await this.publikasi?.publikasiOtomatis(actor);
    return this.mapRow(updated);
  }

  async hapus(id: string, actor?: CmsUserMe): Promise<void> {
    const existing = await this.prisma.prestasi.findFirst({ where: { id, deleted_at: null } });
    if (!existing) throw new NotFoundException('Prestasi tidak ditemukan');
    await this.prisma.$transaction([
      this.prisma.prestasi.update({ where: { id }, data: { deleted_at: new Date(), status: 'ARSIP' } }),
      this.prisma.pengaturanSekolah.updateMany({ where: { id: 1 }, data: { perlu_publikasi: true } }),
    ]);
    await this.publikasi?.publikasiOtomatis(actor);
  }
}
