import { ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import type {
  CmsUserMe,
  ItemGaleri,
  ItemPeminatan,
  JenjangSlug,
  ProgramJenjang as ProgramDtoType,
  TemaJenjang,
} from '@bintar-cms/types';
import { PrismaService } from '../../prisma/prisma.service';
import { PublikasiService } from '../publikasi/publikasi.service';
import type { UpdateProgramDto } from './program.dto';

@Injectable()
export class ProgramService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly publikasi?: PublikasiService,
  ) {}

  private bolehUbah(actor: CmsUserMe, slug: string): boolean {
    if (actor.role === 'SUPER_ADMIN') return true;
    if (actor.role === 'OPERATOR_JENJANG') return actor.jenjang_slug === slug;
    return false;
  }

  private mapRow(
    row: {
      id: string;
      slug: string;
      kode: string;
      tema_jenjang: string;
      nama: string;
      judul: string;
      ringkas: string;
      hero_foto_url: string | null;
      tujuan: string;
      butir_tujuan: unknown;
      peminatan: unknown;
      galeri: unknown;
      brosur_url: string | null;
      brosur_nama: string | null;
      brosur_ukuran: string | null;
      brosur_preview_url: string | null;
      operator_nama: string;
      operator_wa: string;
      operator_email: string;
      urutan: number;
      updated_at: Date;
    },
    actor: CmsUserMe,
  ): ProgramDtoType {
    return {
      ...row,
      slug: row.slug as JenjangSlug,
      tema_jenjang: row.tema_jenjang as TemaJenjang,
      butir_tujuan: (row.butir_tujuan as string[]) ?? [],
      peminatan: (row.peminatan as ItemPeminatan[]) ?? [],
      galeri: (row.galeri as ItemGaleri[]) ?? [],
      updated_at: row.updated_at.toISOString(),
      boleh_ubah: this.bolehUbah(actor, row.slug),
    };
  }

  async daftar(actor: CmsUserMe): Promise<ProgramDtoType[]> {
    const rows = await this.prisma.programJenjang.findMany({ orderBy: { urutan: 'asc' } });
    return rows.map((r) => this.mapRow(r, actor));
  }

  async detail(slug: string, actor: CmsUserMe): Promise<ProgramDtoType> {
    const row = await this.prisma.programJenjang.findUnique({ where: { slug } });
    if (!row) throw new NotFoundException('Program jenjang tidak ditemukan');
    return this.mapRow(row, actor);
  }

  async ubah(slug: string, dto: UpdateProgramDto, actor: CmsUserMe): Promise<ProgramDtoType> {
    if (!this.bolehUbah(actor, slug)) {
      throw new ForbiddenException('Anda tidak berhak mengubah program jenjang ini');
    }
    const existing = await this.prisma.programJenjang.findUnique({ where: { slug } });
    if (!existing) throw new NotFoundException('Program jenjang tidak ditemukan');

    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(dto)) {
      if (v !== undefined) data[k] = v;
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.programJenjang.update({ where: { slug }, data }),
      this.prisma.pengaturanSekolah.updateMany({ where: { id: 1 }, data: { perlu_publikasi: true } }),
    ]);

    await this.publikasi?.publikasiOtomatis(actor);
    return this.mapRow(updated, actor);
  }
}
