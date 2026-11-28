import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { adalahSmk, faseUntukTingkat, formatNamaKelas, TINGKAT_JENJANG, type Kelas } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreateKelasDto, ListKelasQueryDto, UpdateKelasDto } from './kelas.dto';

type Baris = Prisma.KelasGetPayload<object>;

const keKelas = (k: Baris): Kelas => ({
  id: k.id,
  id_ruangan: k.id_ruangan,
  nama_kelas: k.nama_kelas,
  tingkat: k.tingkat,
  fase: k.fase,
  program_keahlian: k.program_keahlian,
  kapasitas: k.kapasitas,
  is_active: k.is_active,
  created_at: k.created_at.toISOString(),
  updated_at: k.updated_at.toISOString(),
});

@Injectable()
export class KelasService {
  constructor(private readonly tenant: TenantPrisma) {}

  async list(q: ListKelasQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.KelasWhereInput = {
      ...(q.tingkat ? { tingkat: q.tingkat } : {}),
      ...(q.is_active === undefined ? {} : { is_active: q.is_active }),
      ...(q.q ? { nama_kelas: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.kelas.findMany({ where, orderBy: [{ tingkat: 'asc' }, { nama_kelas: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.kelas.count({ where }),
    ]);
    return paged(rows.map(keKelas), page, limit, total);
  }

  /**
   * Aturan yang tidak dijaga database: tingkat sah per jenjang, `program_keahlian` (peminatan, mis. TKR) wajib di unit SMK
   * (SMKTR, SMKBM) dan harus kosong di jenjang lain (`API_AND_DB_LOGIC.md` §1, Kelas/Rombel).
   */
  async buat(dto: CreateKelasDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    if (!TINGKAT_JENJANG[jenjang].includes(dto.tingkat)) {
      throw new UnprocessableEntityException(`Tingkat ${dto.tingkat} tidak berlaku untuk ${jenjang} (${TINGKAT_JENJANG[jenjang].join(', ')})`);
    }
    if (adalahSmk(jenjang) && !dto.program_keahlian) throw new UnprocessableEntityException('program_keahlian (peminatan, mis. TKR) wajib untuk SMK');
    if (!adalahSmk(jenjang) && dto.program_keahlian) throw new UnprocessableEntityException('program_keahlian hanya untuk SMK');

    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const program = dto.program_keahlian ?? null;
      await this.pastikanSesuaiTemplate(tx, dto.nama_kelas, dto.tingkat, program);
      if (await tx.kelas.findFirst({ where: { nama_kelas: dto.nama_kelas, tingkat: dto.tingkat, program_keahlian: program }, select: { id: true } })) {
        throw new ConflictException('Kelas dengan nama, tingkat, dan program yang sama sudah ada');
      }
      if (dto.id_ruangan) await this.pastikanRuangan(tx, dto.id_ruangan);
      return tx.kelas.create({
        data: {
          nama_kelas: dto.nama_kelas,
          tingkat: dto.tingkat,
          fase: faseUntukTingkat(dto.tingkat),
          program_keahlian: program,
          kapasitas: dto.kapasitas ?? null,
          id_ruangan: dto.id_ruangan ?? null,
        },
      });
    });
    return ok(keKelas(row), 'Kelas dibuat');
  }

  async ubah(id: string, dto: UpdateKelasDto, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.kelas.findUnique({ where: { id } });
      if (!lama) throw new NotFoundException('Kelas tidak ditemukan');
      if (dto.id_ruangan) await this.pastikanRuangan(tx, dto.id_ruangan);
      // Nama lama yang tidak ada di template tetap boleh disimpan ulang; hanya nama yang BERUBAH wajib mengikuti template (sama dengan dropdown UI).
      if (dto.nama_kelas && dto.nama_kelas !== lama.nama_kelas) await this.pastikanSesuaiTemplate(tx, dto.nama_kelas, lama.tingkat, lama.program_keahlian);
      if (dto.nama_kelas && dto.nama_kelas !== lama.nama_kelas
        && (await tx.kelas.findFirst({
          where: { nama_kelas: dto.nama_kelas, tingkat: lama.tingkat, program_keahlian: lama.program_keahlian, id: { not: id } },
          select: { id: true },
        }))) {
        throw new ConflictException('Kelas dengan nama, tingkat, dan program yang sama sudah ada');
      }
      return tx.kelas.update({
        where: { id },
        // Fase selalu mengikuti tingkat (yang tidak bisa diubah), sehingga menyimpan ulang juga memperbaiki data lama yang tidak cocok.
        data: { nama_kelas: dto.nama_kelas, fase: faseUntukTingkat(lama.tingkat), kapasitas: dto.kapasitas, id_ruangan: dto.id_ruangan, is_active: dto.is_active },
      });
    });
    return ok(keKelas(row), 'Kelas diperbarui');
  }

  /** Kelas yang sudah punya rombel tidak dihapus (riwayat): nonaktifkan lewat PATCH `is_active: false`. */
  async hapus(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.kelas.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Kelas tidak ditemukan');
      if (await tx.rombel.count({ where: { id_kelas: id } })) {
        throw new ConflictException('Kelas sudah punya rombel dan tidak bisa dihapus. Nonaktifkan dengan is_active = false');
      }
      await tx.kelas.delete({ where: { id } });
    });
    return ok(null, 'Kelas dihapus');
  }

  /** ADM-11: nama kelas wajib hasil `formatNamaKelas` dari salah satu template AKTIF jenjang ini (dropdown di UI hanya menawarkan ini). */
  private async pastikanSesuaiTemplate(tx: Prisma.TransactionClient, nama: string, tingkat: string, program: string | null) {
    const templates = await tx.templateKelas.findMany({ where: { is_active: true }, select: { nama_template: true } });
    const sah = templates.map((t) => formatNamaKelas(tingkat, t.nama_template, program));
    if (!sah.includes(nama)) {
      throw new UnprocessableEntityException([{
        field: 'nama_kelas',
        message: sah.length === 0
          ? 'Belum ada template kelas aktif; tambahkan template kelas terlebih dahulu'
          : `Nama kelas harus dipilih dari template kelas aktif (mis. ${sah[0]})`,
      }]);
    }
  }

  private async pastikanRuangan(tx: Prisma.TransactionClient, id: string) {
    if (!(await tx.ruangan.findUnique({ where: { id }, select: { id: true } }))) {
      throw new UnprocessableEntityException('Ruangan tidak ditemukan');
    }
  }
}
