import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ArsipDokumen } from '@siakad/shared-types';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { StorageService } from '../storage/storage.service';
import { CreateArsipDto, type ListArsipQueryDto, type UpdateArsipDto } from './arsip.dto';

type Baris = Prisma.ArsipDokumenGetPayload<object>;

const keArsip = (a: Baris): ArsipDokumen => ({
  id: a.id,
  judul: a.judul,
  kategori: a.kategori,
  nomor_dokumen: a.nomor_dokumen,
  deskripsi: a.deskripsi,
  tahun: a.tahun,
  id_storage_object: a.id_storage_object,
  id_uploader: a.id_uploader,
  created_at: a.created_at.toISOString(),
  updated_at: a.updated_at.toISOString(),
});

const PESAN_TIDAK_ADA = 'Arsip tidak ditemukan';
/** Batas satu field teks multipart: busboy memotong diam-diam di 1024 byte (StorageService), jadi ditolak sebelum itu. */
const MAKS_BYTE_FIELD = 1000;

/** Field teks multipart tidak lewat ValidationPipe, jadi divalidasi di sini dengan aturan dan bentuk galat yang sama. */
export async function validasiBidang(bidang: Readonly<Record<string, string>>): Promise<CreateArsipDto> {
  for (const [nama, nilai] of Object.entries(bidang)) {
    if (Buffer.byteLength(nilai, 'utf8') > MAKS_BYTE_FIELD) {
      throw new BadRequestException([{ field: nama, message: `${nama} melebihi ${MAKS_BYTE_FIELD} byte` }]);
    }
  }
  const dto = plainToInstance(CreateArsipDto, { ...bidang });
  const galat = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  if (galat.length) {
    throw new BadRequestException(galat.map((e) => ({ field: e.property, message: Object.values(e.constraints ?? {}).join(', ') || 'Tidak valid' })));
  }
  return dto;
}

@Injectable()
export class ArsipService {
  constructor(private readonly tenant: TenantPrisma, private readonly storage: StorageService) {}

  /** `arsip_dokumen` tanpa RLS, jadi bacaan boleh lewat `tenant.db`. Arsip yang sudah dihapus (soft delete) tidak ikut. */
  async list(q: ListArsipQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.ArsipDokumenWhereInput = {
      deleted_at: null,
      ...(q.kategori ? { kategori: { equals: q.kategori, mode: 'insensitive' } } : {}),
      ...(q.tahun ? { tahun: q.tahun } : {}),
      ...(q.q
        ? { OR: [{ judul: { contains: q.q, mode: 'insensitive' } }, { nomor_dokumen: { contains: q.q, mode: 'insensitive' } }] }
        : {}),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.arsipDokumen.findMany({ where, orderBy: [{ created_at: 'desc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.arsipDokumen.count({ where }),
    ]);
    return paged(rows.map(keArsip), page, limit, total);
  }

  async get(id: string) {
    const row = await this.tenant.db.arsipDokumen.findFirst({ where: { id, deleted_at: null } });
    if (!row) throw new NotFoundException(PESAN_TIDAK_ADA);
    return ok(keArsip(row));
  }

  /**
   * Multipart: field teks (`judul`, `kategori`, ...) WAJIB dikirim SEBELUM `file`. Urutan: validasi field (sebelum byte pertama
   * diunggah), stream ke penyimpanan lewat StorageService, lalu satu transaksi yang menautkan objek (`PENDING` -> `ATTACHED`) dan
   * menulis `arsip_dokumen`. Bila transaksi gagal, objek tetap `PENDING` dan dibersihkan GC. Pemilik unggahan (`id_uploader`)
   * diambil dari JWT, bukan dari payload.
   */
  async create(req: Request, aktor: Aktor) {
    // Dibaca sebelum stream: event busboy dapat keluar dari konteks AsyncLocalStorage. Fail-closed bila route lupa @JenjangScope().
    const jenjang = this.tenant.jenjang;
    let dto: CreateArsipDto | undefined;
    const { id: idObjek } = await this.storage.upload(req, jenjang, 'arsip', {
      sebelumSimpan: async (bidang) => {
        dto = await validasiBidang(bidang);
      },
    });
    if (!dto) throw new BadRequestException('Field arsip tidak valid');
    const isi = dto;

    const idArsip = randomUUID();
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      await this.storage.attachStorage(tx, idObjek, 'arsip', idArsip);
      return tx.arsipDokumen.create({
        data: {
          id: idArsip,
          judul: isi.judul,
          kategori: isi.kategori,
          nomor_dokumen: isi.nomor_dokumen ?? null,
          deskripsi: isi.deskripsi ?? null,
          tahun: isi.tahun ?? null,
          id_storage_object: idObjek,
          id_uploader: aktor.id,
        },
      });
    });
    return ok(keArsip(row), 'Arsip dibuat');
  }

  /** Hanya metadata. Berkasnya tidak dapat diganti. */
  async update(id: string, dto: UpdateArsipDto, aktor: Aktor) {
    const data: Prisma.ArsipDokumenUncheckedUpdateInput = {
      ...(dto.judul !== undefined ? { judul: dto.judul } : {}),
      ...(dto.kategori !== undefined ? { kategori: dto.kategori } : {}),
      ...(dto.nomor_dokumen !== undefined ? { nomor_dokumen: dto.nomor_dokumen } : {}),
      ...(dto.tahun !== undefined ? { tahun: dto.tahun } : {}),
      ...(dto.deskripsi !== undefined ? { deskripsi: dto.deskripsi } : {}),
    };
    if (Object.keys(data).length === 0) throw new BadRequestException('Tidak ada field yang diubah');
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.arsipDokumen.findFirst({ where: { id, deleted_at: null }, select: { id: true } }))) {
        throw new NotFoundException(PESAN_TIDAK_ADA);
      }
      return tx.arsipDokumen.update({ where: { id }, data });
    });
    return ok(keArsip(row), 'Arsip diperbarui');
  }

  /** Soft delete. Berkas di penyimpanan tetap ada (kontrak), jadi `storage_objects` tidak disentuh. Menghapus dua kali dijawab 404. */
  async remove(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      const n = await tx.arsipDokumen.updateMany({ where: { id, deleted_at: null }, data: { deleted_at: new Date() } });
      if (n.count !== 1) throw new NotFoundException(PESAN_TIDAK_ADA);
    });
    return ok(null, 'Arsip dihapus');
  }
}
