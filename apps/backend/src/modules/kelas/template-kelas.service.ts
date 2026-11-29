import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { TemplateKelas } from '@siakad/shared-types';
import { ok } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreateTemplateKelasDto, ListTemplateKelasQueryDto, UpdateTemplateKelasDto } from './kelas.dto';
import { bentrokUnik } from './tanggal';

type Baris = Prisma.TemplateKelasGetPayload<object>;
type Tx = Prisma.TransactionClient;

const URUTAN_BAKU = [{ urutan: 'asc' as const }, { nama_template: 'asc' as const }, { id: 'asc' as const }];

const keTemplate = (t: Baris): TemplateKelas => ({
  id: t.id,
  nama_template: t.nama_template,
  urutan: t.urutan,
  is_active: t.is_active,
  created_at: t.created_at.toISOString(),
  updated_at: t.updated_at.toISOString(),
});

/**
 * Pengelolaan template akhiran/paralel nama rombel per jenjang (ADM-12).
 * Urutan selalu rapat 1..N tanpa loncat atau duplikat; mendukung posisi paling atas, paling bawah, dan tukar urutan.
 * Menghapus atau menonaktifkan template tidak mengubah `rombel.nama_rombel` yang sudah ada.
 */
@Injectable()
export class TemplateKelasService {
  constructor(private readonly tenant: TenantPrisma) {}

  /** Serialisasi penataan ulang urutan per schema agar tidak terjadi urutan ganda/loncat saat tulis bersamaan. */
  private async kunciUrutan(tx: Tx) {
    if (typeof tx.$executeRaw === 'function') {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('template-kelas:' || current_schema(), 0))`;
    }
  }

  /** Menyelaraskan nilai `urutan` menjadi rapat 1..N sesuai susunan array; hanya menulis baris yang berubah. */
  private async terapkanUrutan(tx: Tx, susunan: Baris[]): Promise<Baris[]> {
    const hasil: Baris[] = [];
    for (let i = 0; i < susunan.length; i++) {
      const item = susunan[i]!;
      const targetUrutan = i + 1;
      if (item.urutan !== targetUrutan) {
        const diperbarui = await tx.templateKelas.update({ where: { id: item.id }, data: { urutan: targetUrutan } });
        hasil.push(diperbarui ?? { ...item, urutan: targetUrutan });
      } else {
        hasil.push(item);
      }
    }
    return hasil;
  }

  async list(q: ListTemplateKelasQueryDto) {
    const where: Prisma.TemplateKelasWhereInput = q.is_active === undefined ? {} : { is_active: q.is_active };
    const rows = await this.tenant.db.templateKelas.findMany({
      where,
      orderBy: URUTAN_BAKU,
    });
    return ok(rows.map(keTemplate));
  }

  async buat(dto: CreateTemplateKelasDto, aktor: Aktor) {
    if (dto.posisi === 'TUKAR' && !dto.tukar_dengan_id) {
      throw new UnprocessableEntityException('Pilih template yang ingin ditukar urutannya');
    }
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        await this.kunciUrutan(tx);
        const ada = await tx.templateKelas.findFirst({
          where: { nama_template: { equals: dto.nama_template, mode: 'insensitive' } },
          select: { id: true },
        });
        if (ada) throw new ConflictException('Template rombel dengan nama tersebut sudah ada');

        const semua = await tx.templateKelas.findMany({ orderBy: URUTAN_BAKU });
        let idxTukar = -1;
        if (dto.posisi === 'TUKAR') {
          idxTukar = semua.findIndex((t) => t.id === dto.tukar_dengan_id);
          if (idxTukar < 0) throw new UnprocessableEntityException('Template tujuan tukar tidak ditemukan');
        }

        const dibuat = await tx.templateKelas.create({
          data: { nama_template: dto.nama_template, urutan: semua.length + 1 },
        });

        let susunan: Baris[];
        if (dto.posisi === 'ATAS') {
          susunan = [dibuat, ...semua];
        } else if (dto.posisi === 'TUKAR') {
          susunan = [...semua, dibuat];
          const akhir = susunan.length - 1;
          [susunan[idxTukar], susunan[akhir]] = [susunan[akhir]!, susunan[idxTukar]!];
        } else if (dto.posisi === 'BAWAH' || dto.urutan === undefined) {
          susunan = [...semua, dibuat];
        } else {
          const idx = Math.max(0, Math.min(semua.length, dto.urutan - 1));
          susunan = [...semua];
          susunan.splice(idx, 0, dibuat);
        }

        const rapi = await this.terapkanUrutan(tx, susunan);
        return rapi.find((t) => t.id === dibuat.id) ?? dibuat;
      });
      return ok(keTemplate(row), 'Template rombel dibuat');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('Template rombel dengan nama tersebut sudah ada');
      throw e;
    }
  }

  async ubah(id: string, dto: UpdateTemplateKelasDto, aktor: Aktor) {
    if (dto.posisi === 'TUKAR' && !dto.tukar_dengan_id) {
      throw new UnprocessableEntityException('Pilih template yang ingin ditukar urutannya');
    }
    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        await this.kunciUrutan(tx);
        const lama = await tx.templateKelas.findUnique({ where: { id } });
        if (!lama) throw new NotFoundException('Template rombel tidak ditemukan');
        if (dto.nama_template && dto.nama_template.toLowerCase() !== lama.nama_template.toLowerCase()) {
          const bentrok = await tx.templateKelas.findFirst({
            where: { nama_template: { equals: dto.nama_template, mode: 'insensitive' }, id: { not: id } },
            select: { id: true },
          });
          if (bentrok) throw new ConflictException('Template rombel dengan nama tersebut sudah ada');
        }

        const semua = await tx.templateKelas.findMany({ orderBy: URUTAN_BAKU });
        let targetIdxTukar = -1;
        if (dto.posisi === 'TUKAR') {
          targetIdxTukar = semua.findIndex((t) => t.id === dto.tukar_dengan_id);
          if (targetIdxTukar < 0) throw new UnprocessableEntityException('Template tujuan tukar tidak ditemukan');
        }

        const terbarui =
          dto.nama_template !== undefined || dto.is_active !== undefined
            ? await tx.templateKelas.update({
                where: { id },
                data: {
                  ...(dto.nama_template !== undefined ? { nama_template: dto.nama_template } : {}),
                  ...(dto.is_active !== undefined ? { is_active: dto.is_active } : {}),
                },
              })
            : lama;

        const susunan = semua.map((t) => (t.id === id ? terbarui : t));
        const curIdx = susunan.findIndex((t) => t.id === id);
        if (curIdx >= 0) {
          if (dto.posisi === 'ATAS') {
            const [item] = susunan.splice(curIdx, 1);
            susunan.unshift(item!);
          } else if (dto.posisi === 'BAWAH') {
            const [item] = susunan.splice(curIdx, 1);
            susunan.push(item!);
          } else if (dto.posisi === 'TUKAR' && targetIdxTukar !== curIdx) {
            [susunan[curIdx], susunan[targetIdxTukar]] = [susunan[targetIdxTukar]!, susunan[curIdx]!];
          } else if (dto.posisi === undefined && dto.urutan !== undefined) {
            const [item] = susunan.splice(curIdx, 1);
            const idx = Math.max(0, Math.min(susunan.length, dto.urutan - 1));
            susunan.splice(idx, 0, item!);
          }
        }

        const rapi = await this.terapkanUrutan(tx, susunan);
        return rapi.find((t) => t.id === id) ?? terbarui;
      });
      return ok(keTemplate(row), 'Template rombel diperbarui');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('Template rombel dengan nama tersebut sudah ada');
      throw e;
    }
  }

  async hapus(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      await this.kunciUrutan(tx);
      if (!(await tx.templateKelas.findUnique({ where: { id }, select: { id: true } }))) {
        throw new NotFoundException('Template rombel tidak ditemukan');
      }
      await tx.templateKelas.delete({ where: { id } });
      const sisa = await tx.templateKelas.findMany({ orderBy: URUTAN_BAKU });
      await this.terapkanUrutan(tx, sisa);
    });
    return ok(null, 'Template rombel dihapus');
  }
}
