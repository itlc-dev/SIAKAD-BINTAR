import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { PeriodePpdb, PeriodePpdbPublik, StatusPeriodePpdb } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/yayasan';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreatePeriodeDto, ListPeriodeQueryDto, ListPeriodePublikQueryDto, UpdatePeriodeDto } from './ppdb.dto';
import { bacaPersyaratan, hariIniWib, keTanggal, parseTanggal, pastikanJenisUnik, transaksiYayasan } from './ppdb.shared';

/** Status yang memakai kuota. */
export const STATUS_PAKAI_KUOTA = ['DITERIMA', 'DAFTAR_ULANG'];

/** Perpindahan status periode. DITUTUP boleh dibuka lagi (perpanjangan); SELESAI final. */
const ALUR: Record<StatusPeriodePpdb, StatusPeriodePpdb[]> = {
  DRAFT: ['DIBUKA'],
  DIBUKA: ['DITUTUP'],
  DITUTUP: ['DIBUKA', 'SELESAI'],
  SELESAI: [],
};

type BarisPeriode = Prisma.PpdbPeriodeGetPayload<object>;

function tanggal(s: string, nama: string): Date {
  const d = parseTanggal(s);
  if (!d) throw new UnprocessableEntityException(`${nama} tidak ada di kalender`);
  return d;
}

/** Tahun ajaran harus dua tahun berurutan: 2026/2027 sah, 2026/2028 tidak. */
function periksaTahunAjaran(ta: string) {
  const [a, b] = ta.split('/').map(Number);
  if (b !== a! + 1) throw new UnprocessableEntityException('tahun_ajaran harus dua tahun berurutan, mis. 2026/2027');
}

@Injectable()
export class PeriodeService {
  constructor(private readonly prisma: PrismaManager, private readonly tenant: TenantPrisma) {}

  /** Publik: hanya periode yang berstatus DIBUKA dan hari ini (WIB) berada di dalam rentang tanggalnya. */
  async publik(q: ListPeriodePublikQueryDto) {
    const hari = hariIniWib();
    const rows = await this.prisma.yayasan.ppdbPeriode.findMany({
      where: {
        status: 'DIBUKA',
        tgl_buka: { lte: hari },
        tgl_tutup: { gte: hari },
        ...(q.jenjang ? { unit_jenjang: { kode_jenjang: q.jenjang } } : {}),
      },
      include: { unit_jenjang: { select: { kode_jenjang: true } } },
      orderBy: [{ tgl_tutup: 'asc' }, { id: 'asc' }],
      take: 50,
    });
    const data: PeriodePpdbPublik[] = rows.map((p) => ({
      id: p.id,
      jenjang: p.unit_jenjang.kode_jenjang,
      tahun_ajaran: p.tahun_ajaran,
      nama_periode: p.nama_periode,
      tgl_buka: keTanggal(p.tgl_buka),
      tgl_tutup: keTanggal(p.tgl_tutup),
      persyaratan: bacaPersyaratan(p.persyaratan),
    }));
    return ok(data);
  }

  private async hitung(ids: string[]) {
    if (!ids.length) return { semua: new Map<string, number>(), diterima: new Map<string, number>() };
    const [semua, diterima] = await Promise.all([
      this.prisma.yayasan.ppdbPendaftar.groupBy({ by: ['id_ppdb_periode'], where: { id_ppdb_periode: { in: ids } }, _count: { _all: true } }),
      this.prisma.yayasan.ppdbPendaftar.groupBy({
        by: ['id_ppdb_periode'],
        where: { id_ppdb_periode: { in: ids }, status_pendaftaran: { in: STATUS_PAKAI_KUOTA } },
        _count: { _all: true },
      }),
    ]);
    return {
      semua: new Map(semua.map((r) => [r.id_ppdb_periode, r._count._all])),
      diterima: new Map(diterima.map((r) => [r.id_ppdb_periode, r._count._all])),
    };
  }

  private keDto(p: BarisPeriode, semua: number, diterima: number): PeriodePpdb {
    return {
      id: p.id,
      tahun_ajaran: p.tahun_ajaran,
      nama_periode: p.nama_periode,
      tgl_buka: keTanggal(p.tgl_buka),
      tgl_tutup: keTanggal(p.tgl_tutup),
      status: p.status as StatusPeriodePpdb,
      kuota: p.kuota,
      persyaratan: bacaPersyaratan(p.persyaratan),
      jumlah_pendaftar: semua,
      jumlah_diterima: diterima,
      created_at: p.created_at.toISOString(),
      updated_at: p.updated_at.toISOString(),
    };
  }

  /** Admin jenjang: semua periode jenjang aktif, termasuk DRAFT. */
  async list(q: ListPeriodeQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.PpdbPeriodeWhereInput = {
      unit_jenjang: { kode_jenjang: this.tenant.jenjang },
      ...(q.tahun_ajaran ? { tahun_ajaran: q.tahun_ajaran } : {}),
      ...(q.status ? { status: q.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.yayasan.ppdbPeriode.findMany({
        where,
        orderBy: [{ tgl_buka: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.yayasan.ppdbPeriode.count({ where }),
    ]);
    const n = await this.hitung(rows.map((r) => r.id));
    return paged(rows.map((r) => this.keDto(r, n.semua.get(r.id) ?? 0, n.diterima.get(r.id) ?? 0)), page, limit, total);
  }

  async buat(dto: CreatePeriodeDto, aktor: Aktor) {
    const buka = tanggal(dto.tgl_buka, 'tgl_buka');
    const tutup = tanggal(dto.tgl_tutup, 'tgl_tutup');
    if (tutup < buka) throw new UnprocessableEntityException('tgl_tutup tidak boleh sebelum tgl_buka');
    periksaTahunAjaran(dto.tahun_ajaran);
    const persyaratan = dto.persyaratan ?? [];
    pastikanJenisUnik(persyaratan);
    const unit = await this.prisma.yayasan.unitJenjang.findUnique({ where: { kode_jenjang: this.tenant.jenjang }, select: { id: true } });
    if (!unit) throw new UnprocessableEntityException(`Unit jenjang ${this.tenant.jenjang} belum ada`);
    const row = await transaksiYayasan(this.prisma, aktor, (tx) =>
      tx.ppdbPeriode.create({
        data: {
          id_unit_jenjang: unit.id,
          tahun_ajaran: dto.tahun_ajaran,
          nama_periode: dto.nama_periode,
          tgl_buka: buka,
          tgl_tutup: tutup,
          kuota: dto.kuota,
          status: 'DRAFT',
          persyaratan: persyaratan.map((p) => ({ jenis_berkas: p.jenis_berkas, nama: p.nama, wajib: p.wajib })),
        },
      }));
    return ok(this.keDto(row, 0, 0), 'Periode PPDB dibuat');
  }

  /**
   * Ubah data dan/atau status. Baris periode dikunci `FOR UPDATE`: seleksi (yang mengunci baris yang sama) dan perubahan kuota
   * tidak bisa saling menyalip. Periode SELESAI tidak bisa diubah. Kuota tidak boleh di bawah jumlah yang sudah diterima.
   */
  async ubah(id: string, dto: UpdatePeriodeDto, aktor: Aktor) {
    const row = await transaksiYayasan(this.prisma, aktor, async (tx) => {
      const [kunci] = await tx.$queryRaw<{ id: string }[]>`
        SELECT per.id FROM schema_yayasan.ppdb_periode per
        JOIN schema_yayasan.unit_jenjang un ON un.id = per.id_unit_jenjang
        WHERE per.id = ${id}::uuid AND un.kode_jenjang = ${this.tenant.jenjang} FOR UPDATE OF per`;
      if (!kunci) throw new NotFoundException('Periode PPDB tidak ditemukan');
      const lama = await tx.ppdbPeriode.findUniqueOrThrow({ where: { id } });
      if (lama.status === 'SELESAI') throw new ConflictException('Periode yang sudah SELESAI tidak dapat diubah');

      const buka = dto.tgl_buka ? tanggal(dto.tgl_buka, 'tgl_buka') : lama.tgl_buka;
      const tutup = dto.tgl_tutup ? tanggal(dto.tgl_tutup, 'tgl_tutup') : lama.tgl_tutup;
      if (tutup < buka) throw new UnprocessableEntityException('tgl_tutup tidak boleh sebelum tgl_buka');
      if (dto.tahun_ajaran) periksaTahunAjaran(dto.tahun_ajaran);
      if (dto.persyaratan) pastikanJenisUnik(dto.persyaratan);

      const status = (dto.status ?? lama.status) as StatusPeriodePpdb;
      if (status !== lama.status) {
        if (!ALUR[lama.status as StatusPeriodePpdb].includes(status)) {
          throw new ConflictException(`Status ${lama.status} tidak dapat langsung menjadi ${status}`);
        }
        if (status === 'DIBUKA' && tutup < hariIniWib()) {
          throw new UnprocessableEntityException('Periode tidak dapat dibuka: tgl_tutup sudah lewat. Perpanjang tgl_tutup dulu');
        }
      }
      if (dto.kuota !== undefined) {
        const dipakai = await tx.ppdbPendaftar.count({ where: { id_ppdb_periode: id, status_pendaftaran: { in: STATUS_PAKAI_KUOTA } } });
        if (dto.kuota < dipakai) throw new ConflictException(`Kuota tidak boleh di bawah jumlah yang sudah diterima (${dipakai})`);
      }

      return tx.ppdbPeriode.update({
        where: { id },
        data: {
          ...(dto.tahun_ajaran ? { tahun_ajaran: dto.tahun_ajaran } : {}),
          ...(dto.nama_periode ? { nama_periode: dto.nama_periode } : {}),
          tgl_buka: buka,
          tgl_tutup: tutup,
          ...(dto.kuota !== undefined ? { kuota: dto.kuota } : {}),
          ...(dto.persyaratan ? { persyaratan: dto.persyaratan.map((p) => ({ jenis_berkas: p.jenis_berkas, nama: p.nama, wajib: p.wajib })) } : {}),
          status,
        },
      });
    });
    const n = await this.hitung([row.id]);
    return ok(this.keDto(row, n.semua.get(row.id) ?? 0, n.diterima.get(row.id) ?? 0), 'Periode PPDB diperbarui');
  }
}
