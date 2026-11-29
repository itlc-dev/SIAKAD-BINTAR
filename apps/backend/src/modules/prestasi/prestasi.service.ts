import { Injectable, NotFoundException } from '@nestjs/common';
import type { JenisPrestasi, PrestasiSiswaItem, TingkatPrestasi } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { AuthUser } from '../../common/guards/access';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreatePrestasiDto, ListPrestasiQueryDto, UpdatePrestasiDto } from './prestasi.dto';

const INCLUDE_PRESTASI = {
  siswa: { select: { nama_lengkap: true, nis: true, nisn: true } },
  semester: { select: { semester_ke: true, tahun_ajaran: { select: { kode: true, nama: true } } } },
} satisfies Prisma.PrestasiSiswaInclude;

type BarisPrestasi = Prisma.PrestasiSiswaGetPayload<{ include: typeof INCLUDE_PRESTASI }>;

const labelSemester = (ke: number): string => (ke === 1 ? 'Semester Ganjil' : 'Semester Genap');

const kePrestasi = (r: BarisPrestasi): PrestasiSiswaItem => ({
  id: r.id,
  id_siswa: r.id_siswa,
  nama_siswa: r.siswa.nama_lengkap,
  nis: r.siswa.nis,
  nisn: r.siswa.nisn,
  id_semester: r.id_semester,
  nama_semester: labelSemester(r.semester.semester_ke),
  tahun_ajaran: r.semester.tahun_ajaran.kode || r.semester.tahun_ajaran.nama,
  jenis: r.jenis as JenisPrestasi,
  nama: r.nama,
  tingkat: r.tingkat as TingkatPrestasi,
  keterangan: r.keterangan,
  created_at: r.created_at.toISOString(),
  updated_at: r.updated_at.toISOString(),
});

@Injectable()
export class PrestasiService {
  constructor(private readonly tenant: TenantPrisma) {}

  async list(q: ListPrestasiQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.PrestasiSiswaWhereInput = {
      ...(q.id_siswa ? { id_siswa: q.id_siswa } : {}),
      ...(q.id_semester ? { id_semester: q.id_semester } : {}),
      ...(q.jenis ? { jenis: q.jenis } : {}),
      ...(q.tingkat ? { tingkat: q.tingkat } : {}),
      ...(q.q
        ? {
            OR: [
              { nama: { contains: q.q, mode: 'insensitive' } },
              { keterangan: { contains: q.q, mode: 'insensitive' } },
              { siswa: { nama_lengkap: { contains: q.q, mode: 'insensitive' } } },
              { siswa: { nis: { startsWith: q.q } } },
              { siswa: { nisn: { startsWith: q.q } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.tenant.db.prestasiSiswa.findMany({
        where,
        include: INCLUDE_PRESTASI,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.tenant.db.prestasiSiswa.count({ where }),
    ]);
    return paged(rows.map(kePrestasi), page, limit, total);
  }

  async saya(user: AuthUser, q: ListPrestasiQueryDto) {
    const siswa = await this.tenant.db.siswa.findFirst({ where: { id_user: user.sub }, select: { id: true } });
    if (!siswa) return paged([], q.page ?? 1, q.limit ?? 20, 0);
    return this.list({ ...q, id_siswa: siswa.id });
  }

  async detail(id: string) {
    const row = await this.tenant.db.prestasiSiswa.findUnique({ where: { id }, include: INCLUDE_PRESTASI });
    if (!row) throw new NotFoundException('Prestasi siswa tidak ditemukan');
    return ok(kePrestasi(row));
  }

  async buat(dto: CreatePrestasiDto, aktor: Aktor) {
    const [siswa, semester] = await Promise.all([
      this.tenant.db.siswa.findUnique({ where: { id: dto.id_siswa }, select: { id: true } }),
      this.tenant.db.semester.findUnique({ where: { id: dto.id_semester }, select: { id: true } }),
    ]);
    if (!siswa) throw new NotFoundException('Siswa tidak ditemukan');
    if (!semester) throw new NotFoundException('Semester tidak ditemukan');

    const dibuat = await this.tenant.transaksi(aktor, (tx) =>
      tx.prestasiSiswa.create({
        data: {
          id_siswa: dto.id_siswa,
          id_semester: dto.id_semester,
          jenis: dto.jenis,
          nama: dto.nama,
          tingkat: dto.tingkat,
          keterangan: dto.keterangan === undefined ? null : dto.keterangan || null,
        },
        include: INCLUDE_PRESTASI,
      }),
    );
    return ok(kePrestasi(dibuat), 'Prestasi siswa berhasil dicatat');
  }

  async ubah(id: string, dto: UpdatePrestasiDto, aktor: Aktor) {
    const lama = await this.tenant.db.prestasiSiswa.findUnique({ where: { id }, select: { id: true } });
    if (!lama) throw new NotFoundException('Prestasi siswa tidak ditemukan');
    if (dto.id_semester) {
      const semester = await this.tenant.db.semester.findUnique({ where: { id: dto.id_semester }, select: { id: true } });
      if (!semester) throw new NotFoundException('Semester tidak ditemukan');
    }

    const diperbarui = await this.tenant.transaksi(aktor, (tx) =>
      tx.prestasiSiswa.update({
        where: { id },
        data: {
          ...(dto.id_semester !== undefined ? { id_semester: dto.id_semester } : {}),
          ...(dto.jenis !== undefined ? { jenis: dto.jenis } : {}),
          ...(dto.nama !== undefined ? { nama: dto.nama } : {}),
          ...(dto.tingkat !== undefined ? { tingkat: dto.tingkat } : {}),
          ...(dto.keterangan !== undefined ? { keterangan: dto.keterangan || null } : {}),
        },
        include: INCLUDE_PRESTASI,
      }),
    );
    return ok(kePrestasi(diperbarui), 'Prestasi siswa diperbarui');
  }

  async hapus(id: string, aktor: Aktor) {
    const lama = await this.tenant.db.prestasiSiswa.findUnique({ where: { id }, select: { id: true } });
    if (!lama) throw new NotFoundException('Prestasi siswa tidak ditemukan');
    await this.tenant.transaksi(aktor, (tx) => tx.prestasiSiswa.delete({ where: { id } }));
    return ok(null, 'Prestasi siswa dihapus');
  }
}
