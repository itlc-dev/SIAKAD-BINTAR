import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { PemeliharaanAset } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreatePemeliharaanDto, ListPemeliharaanQueryDto } from './pemeliharaan.dto';
import { keTanggal, parseTanggal } from './tanggal';

const SERTAKAN = {
  penanggung_jawab: { select: { id: true, nama_lengkap: true } },
} satisfies Prisma.PemeliharaanAsetInclude;

type Baris = Prisma.PemeliharaanAsetGetPayload<{ include: typeof SERTAKAN }>;

const kePemeliharaan = (p: Baris): PemeliharaanAset => ({
  id: p.id,
  id_aset: p.id_aset,
  id_penanggung_jawab: p.id_penanggung_jawab,
  penanggung_jawab: p.penanggung_jawab,
  tanggal: keTanggal(p.tanggal),
  jenis_pemeliharaan: p.jenis_pemeliharaan,
  deskripsi: p.deskripsi,
  biaya: p.biaya === null ? null : p.biaya.toNumber(),
  created_at: p.created_at.toISOString(),
});

const PESAN_ASET_TIDAK_ADA = 'Aset tidak ditemukan';

@Injectable()
export class PemeliharaanService {
  constructor(private readonly tenant: TenantPrisma) {}

  /** Riwayat terbaru dulu. Aset yang sudah dihapus dijawab 404 (riwayatnya tetap ada di database, tidak ditampilkan). */
  async list(idAset: string, q: ListPemeliharaanQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const db = this.tenant.db;
    if (!(await db.inventarisAset.findFirst({ where: { id: idAset, deleted_at: null }, select: { id: true } }))) {
      throw new NotFoundException(PESAN_ASET_TIDAK_ADA);
    }
    const where = { id_aset: idAset };
    const [rows, total] = await Promise.all([
      db.pemeliharaanAset.findMany({ where, include: SERTAKAN, orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }], skip: (page - 1) * limit, take: limit }),
      db.pemeliharaanAset.count({ where }),
    ]);
    return paged(rows.map(kePemeliharaan), page, limit, total);
  }

  async create(idAset: string, dto: CreatePemeliharaanDto, aktor: Aktor) {
    const tanggal = parseTanggal(dto.tanggal);
    if (!tanggal) throw new UnprocessableEntityException('Tanggal tidak ada di kalender');
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.inventarisAset.findFirst({ where: { id: idAset, deleted_at: null }, select: { id: true } }))) {
        throw new NotFoundException(PESAN_ASET_TIDAK_ADA);
      }
      if (dto.id_penanggung_jawab && !(await tx.staf.findFirst({ where: { id: dto.id_penanggung_jawab, deleted_at: null }, select: { id: true } }))) {
        throw new UnprocessableEntityException('Penanggung jawab tidak ditemukan di staf jenjang ini');
      }
      return tx.pemeliharaanAset.create({
        data: {
          id_aset: idAset,
          id_penanggung_jawab: dto.id_penanggung_jawab ?? null,
          tanggal,
          jenis_pemeliharaan: dto.jenis_pemeliharaan,
          deskripsi: dto.deskripsi ?? null,
          biaya: dto.biaya ?? null,
        },
        include: SERTAKAN,
      });
    });
    return ok(kePemeliharaan(row), 'Pemeliharaan dicatat');
  }
}
