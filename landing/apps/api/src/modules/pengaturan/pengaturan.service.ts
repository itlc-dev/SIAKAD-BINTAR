import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import type { CmsUserMe, ItemFaq, PengaturanSekolah as PengaturanDtoType, TonggakSejarah } from '@bintar-cms/types';
import { PrismaService } from '../../prisma/prisma.service';
import { PublikasiService } from '../publikasi/publikasi.service';
import type { UpdatePengaturanDto } from './pengaturan.dto';

@Injectable()
export class PengaturanService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly publikasi?: PublikasiService,
  ) {}

  async ambil(): Promise<PengaturanDtoType> {
    const row = await this.prisma.pengaturanSekolah.findUnique({ where: { id: 1 } });
    if (!row) throw new NotFoundException('Pengaturan sekolah belum diinisialisasi');
    return {
      ...row,
      tentang_paragraf: (row.tentang_paragraf as string[]) ?? [],
      misi: (row.misi as string[]) ?? [],
      sejarah: (row.sejarah as unknown as TonggakSejarah[]) ?? [],
      faq: (row.faq as unknown as ItemFaq[]) ?? [],
      updated_at: row.updated_at.toISOString(),
    };
  }

  async ubah(dto: UpdatePengaturanDto, actor?: CmsUserMe): Promise<PengaturanDtoType> {
    const data: Record<string, unknown> = { perlu_publikasi: true };
    const entries = Object.entries(dto) as [string, unknown][];
    for (const [k, v] of entries) {
      if (v !== undefined) data[k] = v;
    }

    const row = await this.prisma.pengaturanSekolah.update({
      where: { id: 1 },
      data,
    });
    await this.publikasi?.publikasiOtomatis(actor);
    return {
      ...row,
      tentang_paragraf: (row.tentang_paragraf as string[]) ?? [],
      misi: (row.misi as string[]) ?? [],
      sejarah: (row.sejarah as unknown as TonggakSejarah[]) ?? [],
      faq: (row.faq as unknown as ItemFaq[]) ?? [],
      updated_at: row.updated_at.toISOString(),
    };
  }
}
