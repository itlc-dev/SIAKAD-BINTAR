import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  adalahSmk, TINGKAT_JENJANG, type DaftarHadirRuang, type GeneratePenempatanHasil, type JadwalUjianBaris, type JadwalUjianKartu,
  type JadwalUjianSaya, type PengawasUjianBaris, type PeriodeUjianRingkas, type PesertaUjianBaris, type RuangUjianBaris, type SesiUjianBaris,
} from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { hasRole, type AuthUser } from '../../common/guards/access';
import { siswaMilikUser } from '../../common/siswa-milik';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { tanggalSah } from './periode';
import type {
  BuatJadwalUjianDto, BuatPengawasUjianDto, BuatRuangUjianDto, BuatSesiUjianDto, DaftarJadwalUjianQueryDto, DaftarPenempatanQueryDto,
  DaftarPengawasQueryDto, GeneratePenempatanDto, JadwalUjianSayaQueryDto, PindahPesertaDto, UbahJadwalUjianDto, UbahRuangUjianDto,
  UbahSesiUjianDto, UmumkanPenempatanDto,
} from './ujian.dto';

type Db = Prisma.TransactionClient;

const keTanggal = (d: Date): string => d.toISOString().slice(0, 10);
const keJam = (d: Date): string => d.toISOString().slice(11, 16);
const dariJam = (jam: string): Date => new Date(`1970-01-01T${jam}:00.000Z`);
const BATAS_GENERATE_MS = 60_000;
const MAKS_RETRY_SERIAL = 3;

const galatSerial = (e: unknown): boolean => {
  const err = e as { code?: string; meta?: { code?: string }; message?: string } | null;
  const state = err?.meta?.code ?? err?.message?.match(/\b(40001|40P01)\b/)?.[1];
  return err?.code === 'P2034' || state === '40001' || state === '40P01';
};

/**
 * Modul `ujian` bagian F4-07 (BUG-065): sesi, ruang, jadwal, penempatan peserta (`sp_generate_penempatan`, `sp_pindah_peserta`,
 * `sp_umumkan_penempatan`), daftar hadir ruang, pengawas, dan jadwal ujian saya. Aturan bentrok, kapasitas, dan penguncian
 * setelah DIUMUMKAN dijaga fungsi dan trigger di `15_jadwal.sql`.
 */
@Injectable()
export class PenempatanUjianService {
  constructor(private readonly tenant: TenantPrisma) {}

  // ─── Sesi Ujian ──────────────────────────────────────────────────────────────────────────────

  async daftarSesi(idPeriode: string) {
    const rows = await this.tenant.db.sesiUjian.findMany({
      where: { id_periode_ujian: idPeriode },
      include: { _count: { select: { jadwal_ujian: true } } },
      orderBy: [{ no_sesi: 'asc' }, { id: 'asc' }],
    });
    return ok(rows.map((s): SesiUjianBaris => ({
      id: s.id, id_periode_ujian: s.id_periode_ujian, no_sesi: s.no_sesi,
      jam_mulai: keJam(s.jam_mulai), jam_selesai: keJam(s.jam_selesai), jumlah_jadwal: s._count.jadwal_ujian,
    })));
  }

  async buatSesi(dto: BuatSesiUjianDto, aktor: Aktor) {
    if (dto.jam_selesai <= dto.jam_mulai) {
      throw new UnprocessableEntityException([{ field: 'jam_selesai', message: 'Jam selesai harus setelah jam mulai' }]);
    }
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.periodeUjian.count({ where: { id: dto.id_periode_ujian } }))) {
        throw new NotFoundException('Periode ujian tidak ditemukan');
      }
      if (await tx.sesiUjian.count({ where: { id_periode_ujian: dto.id_periode_ujian, no_sesi: dto.no_sesi } })) {
        throw new ConflictException(`Sesi ${dto.no_sesi} sudah ada pada periode ini`);
      }
      return tx.sesiUjian.create({
        data: { id_periode_ujian: dto.id_periode_ujian, no_sesi: dto.no_sesi, jam_mulai: dariJam(dto.jam_mulai), jam_selesai: dariJam(dto.jam_selesai) },
        include: { _count: { select: { jadwal_ujian: true } } },
      });
    });
    return ok<SesiUjianBaris>({
      id: row.id, id_periode_ujian: row.id_periode_ujian, no_sesi: row.no_sesi,
      jam_mulai: keJam(row.jam_mulai), jam_selesai: keJam(row.jam_selesai), jumlah_jadwal: row._count.jadwal_ujian,
    }, 'Sesi ujian ditambahkan');
  }

  async ubahSesi(id: string, dto: UbahSesiUjianDto, aktor: Aktor) {
    if (dto.no_sesi === undefined && dto.jam_mulai === undefined && dto.jam_selesai === undefined) {
      throw new BadRequestException('Tidak ada yang diubah');
    }
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.sesiUjian.findUnique({ where: { id } });
      if (!lama) throw new NotFoundException('Sesi ujian tidak ditemukan');
      const mulai = dto.jam_mulai ?? keJam(lama.jam_mulai);
      const selesai = dto.jam_selesai ?? keJam(lama.jam_selesai);
      if (selesai <= mulai) throw new UnprocessableEntityException([{ field: 'jam_selesai', message: 'Jam selesai harus setelah jam mulai' }]);
      if (dto.no_sesi !== undefined && dto.no_sesi !== lama.no_sesi) {
        if (await tx.sesiUjian.count({ where: { id_periode_ujian: lama.id_periode_ujian, no_sesi: dto.no_sesi } })) {
          throw new ConflictException(`Sesi ${dto.no_sesi} sudah ada pada periode ini`);
        }
      }
      return tx.sesiUjian.update({
        where: { id },
        data: {
          ...(dto.no_sesi !== undefined ? { no_sesi: dto.no_sesi } : {}),
          ...(dto.jam_mulai !== undefined ? { jam_mulai: dariJam(dto.jam_mulai) } : {}),
          ...(dto.jam_selesai !== undefined ? { jam_selesai: dariJam(dto.jam_selesai) } : {}),
        },
        include: { _count: { select: { jadwal_ujian: true } } },
      });
    });
    return ok<SesiUjianBaris>({
      id: row.id, id_periode_ujian: row.id_periode_ujian, no_sesi: row.no_sesi,
      jam_mulai: keJam(row.jam_mulai), jam_selesai: keJam(row.jam_selesai), jumlah_jadwal: row._count.jadwal_ujian,
    }, 'Sesi ujian diperbarui');
  }

  async hapusSesi(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      const s = await tx.sesiUjian.findUnique({ where: { id }, include: { _count: { select: { jadwal_ujian: true, pengawas_ujian: true } } } });
      if (!s) throw new NotFoundException('Sesi ujian tidak ditemukan');
      if (s._count.jadwal_ujian > 0) throw new ConflictException(`Sesi masih dipakai ${s._count.jadwal_ujian} jadwal ujian`);
      if (s._count.pengawas_ujian > 0) throw new ConflictException(`Sesi masih dipakai ${s._count.pengawas_ujian} jadwal pengawas`);
      await tx.sesiUjian.delete({ where: { id } });
    });
    return ok(null, 'Sesi ujian dihapus');
  }

  // ─── Ruang Ujian ─────────────────────────────────────────────────────────────────────────────

  async daftarRuang(idPeriode: string) {
    const rows = await this.tenant.db.ruangUjian.findMany({
      where: { id_periode_ujian: idPeriode },
      include: { ruangan: true, _count: { select: { peserta_ujian: true } } },
      orderBy: [{ urutan: 'asc' }, { ruangan: { kode_ruangan: 'asc' } }],
    });
    return ok(rows.map((r): RuangUjianBaris => ({
      id: r.id, id_periode_ujian: r.id_periode_ujian, id_ruangan: r.id_ruangan,
      kode_ruangan: r.ruangan.kode_ruangan, nama_ruangan: r.ruangan.nama_ruangan, lantai: r.ruangan.lantai,
      kapasitas_ruangan: r.ruangan.kapasitas, kapasitas_ujian: r.kapasitas_ujian, urutan: r.urutan, jumlah_peserta: r._count.peserta_ujian,
    })));
  }

  async buatRuang(dto: BuatRuangUjianDto, aktor: Aktor) {
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.periodeUjian.count({ where: { id: dto.id_periode_ujian } }))) {
        throw new NotFoundException('Periode ujian tidak ditemukan');
      }
      const ruangan = await tx.ruangan.findUnique({ where: { id: dto.id_ruangan } });
      if (!ruangan) throw new NotFoundException('Ruangan tidak ditemukan');
      if (ruangan.kapasitas !== null && dto.kapasitas_ujian > ruangan.kapasitas) {
        throw new UnprocessableEntityException([{ field: 'kapasitas_ujian', message: `Kapasitas ujian (${dto.kapasitas_ujian}) melebihi kapasitas ruangan (${ruangan.kapasitas})` }]);
      }
      if (await tx.ruangUjian.count({ where: { id_periode_ujian: dto.id_periode_ujian, id_ruangan: dto.id_ruangan } })) {
        throw new ConflictException(`Ruangan ${ruangan.nama_ruangan} sudah terdaftar pada periode ini`);
      }
      let urutan = dto.urutan;
      if (urutan === undefined) {
        const maks = await tx.ruangUjian.aggregate({ where: { id_periode_ujian: dto.id_periode_ujian }, _max: { urutan: true } });
        urutan = (maks._max.urutan ?? 0) + 1;
      }
      return tx.ruangUjian.create({
        data: { id_periode_ujian: dto.id_periode_ujian, id_ruangan: dto.id_ruangan, kapasitas_ujian: dto.kapasitas_ujian, urutan },
        include: { ruangan: true, _count: { select: { peserta_ujian: true } } },
      });
    });
    return ok<RuangUjianBaris>({
      id: row.id, id_periode_ujian: row.id_periode_ujian, id_ruangan: row.id_ruangan,
      kode_ruangan: row.ruangan.kode_ruangan, nama_ruangan: row.ruangan.nama_ruangan, lantai: row.ruangan.lantai,
      kapasitas_ruangan: row.ruangan.kapasitas, kapasitas_ujian: row.kapasitas_ujian, urutan: row.urutan, jumlah_peserta: row._count.peserta_ujian,
    }, 'Ruang ujian ditambahkan');
  }

  async ubahRuang(id: string, dto: UbahRuangUjianDto, aktor: Aktor) {
    if (dto.kapasitas_ujian === undefined && dto.urutan === undefined) {
      throw new BadRequestException('Tidak ada yang diubah');
    }
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.ruangUjian.findUnique({ where: { id }, include: { ruangan: true, _count: { select: { peserta_ujian: true } } } });
      if (!lama) throw new NotFoundException('Ruang ujian tidak ditemukan');
      if (dto.kapasitas_ujian !== undefined) {
        if (lama.ruangan.kapasitas !== null && dto.kapasitas_ujian > lama.ruangan.kapasitas) {
          throw new UnprocessableEntityException([{ field: 'kapasitas_ujian', message: `Kapasitas ujian (${dto.kapasitas_ujian}) melebihi kapasitas ruangan (${lama.ruangan.kapasitas})` }]);
        }
        const kursiMaks = await tx.pesertaUjian.aggregate({ where: { id_ruang_ujian: id }, _max: { no_kursi: true } });
        if ((kursiMaks._max.no_kursi ?? 0) > dto.kapasitas_ujian) {
          throw new ConflictException(`Kapasitas tidak boleh lebih kecil dari nomor kursi tertinggi terisi (${kursiMaks._max.no_kursi})`);
        }
      }
      return tx.ruangUjian.update({
        where: { id },
        data: {
          ...(dto.kapasitas_ujian !== undefined ? { kapasitas_ujian: dto.kapasitas_ujian } : {}),
          ...(dto.urutan !== undefined ? { urutan: dto.urutan } : {}),
        },
        include: { ruangan: true, _count: { select: { peserta_ujian: true } } },
      });
    });
    return ok<RuangUjianBaris>({
      id: row.id, id_periode_ujian: row.id_periode_ujian, id_ruangan: row.id_ruangan,
      kode_ruangan: row.ruangan.kode_ruangan, nama_ruangan: row.ruangan.nama_ruangan, lantai: row.ruangan.lantai,
      kapasitas_ruangan: row.ruangan.kapasitas, kapasitas_ujian: row.kapasitas_ujian, urutan: row.urutan, jumlah_peserta: row._count.peserta_ujian,
    }, 'Ruang ujian diperbarui');
  }

  async hapusRuang(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      const r = await tx.ruangUjian.findUnique({ where: { id }, include: { _count: { select: { peserta_ujian: true, pengawas_ujian: true } } } });
      if (!r) throw new NotFoundException('Ruang ujian tidak ditemukan');
      if (r._count.peserta_ujian > 0) throw new ConflictException(`Ruang ujian masih berisi ${r._count.peserta_ujian} peserta`);
      if (r._count.pengawas_ujian > 0) throw new ConflictException(`Ruang ujian masih dipakai ${r._count.pengawas_ujian} jadwal pengawas`);
      await tx.ruangUjian.delete({ where: { id } });
    });
    return ok(null, 'Ruang ujian dihapus');
  }

  // ─── Jadwal Ujian ────────────────────────────────────────────────────────────────────────────

  async daftarJadwal(q: DaftarJadwalUjianQueryDto) {
    const tgl = q.tanggal ? tanggalSah(q.tanggal) : undefined;
    if (q.tanggal && !tgl) throw new UnprocessableEntityException([{ field: 'tanggal', message: 'Tanggal tidak valid' }]);
    const rows = await this.tenant.db.jadwalUjian.findMany({
      where: {
        id_periode_ujian: q.id_periode_ujian,
        ...(q.tingkat ? { tingkat: q.tingkat } : {}),
        ...(q.program_keahlian ? { program_keahlian: q.program_keahlian } : {}),
        ...(tgl ? { tanggal: tgl } : {}),
      },
      include: {
        sesi_ujian: { select: { no_sesi: true, jam_mulai: true, jam_selesai: true } },
        mata_pelajaran: { select: { kode_mapel: true, nama_mapel: true } },
      },
      orderBy: [{ tanggal: 'asc' }, { sesi_ujian: { no_sesi: 'asc' } }, { tingkat: 'asc' }, { id: 'asc' }],
    });
    return ok(rows.map((j): JadwalUjianBaris => ({
      id: j.id, id_periode_ujian: j.id_periode_ujian, id_sesi_ujian: j.id_sesi_ujian,
      no_sesi: j.sesi_ujian.no_sesi, jam_mulai: keJam(j.sesi_ujian.jam_mulai), jam_selesai: keJam(j.sesi_ujian.jam_selesai),
      tanggal: keTanggal(j.tanggal), id_mata_pelajaran: j.id_mata_pelajaran, kode_mapel: j.mata_pelajaran.kode_mapel,
      nama_mapel: j.mata_pelajaran.nama_mapel, tingkat: j.tingkat, program_keahlian: j.program_keahlian,
    })));
  }

  async buatJadwal(dto: BuatJadwalUjianDto, aktor: Aktor) {
    const tgl = tanggalSah(dto.tanggal);
    if (!tgl) throw new UnprocessableEntityException([{ field: 'tanggal', message: 'Tanggal tidak valid' }]);
    const peminatan = this.periksaKohort(dto.tingkat, dto.program_keahlian);
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const periode = await tx.periodeUjian.findUnique({ where: { id: dto.id_periode_ujian }, select: { id: true, tgl_mulai: true, tgl_selesai: true } });
      if (!periode) throw new NotFoundException('Periode ujian tidak ditemukan');
      const mulai = keTanggal(periode.tgl_mulai);
      const selesai = keTanggal(periode.tgl_selesai);
      if (dto.tanggal < mulai || dto.tanggal > selesai) {
        throw new UnprocessableEntityException([{ field: 'tanggal', message: `Tanggal harus dalam periode ujian (${mulai} s.d. ${selesai})` }]);
      }
      const sesi = await tx.sesiUjian.findUnique({ where: { id: dto.id_sesi_ujian }, select: { id_periode_ujian: true } });
      if (!sesi || sesi.id_periode_ujian !== dto.id_periode_ujian) {
        throw new UnprocessableEntityException([{ field: 'id_sesi_ujian', message: 'Sesi ujian bukan milik periode ini' }]);
      }
      if (!(await tx.mataPelajaran.count({ where: { id: dto.id_mata_pelajaran } }))) {
        throw new NotFoundException('Mata pelajaran tidak ditemukan');
      }
      return tx.jadwalUjian.create({
        data: {
          id_periode_ujian: dto.id_periode_ujian, id_sesi_ujian: dto.id_sesi_ujian, tanggal: tgl,
          id_mata_pelajaran: dto.id_mata_pelajaran, tingkat: dto.tingkat, program_keahlian: peminatan,
        },
        include: {
          sesi_ujian: { select: { no_sesi: true, jam_mulai: true, jam_selesai: true } },
          mata_pelajaran: { select: { kode_mapel: true, nama_mapel: true } },
        },
      });
    });
    return ok<JadwalUjianBaris>({
      id: row.id, id_periode_ujian: row.id_periode_ujian, id_sesi_ujian: row.id_sesi_ujian,
      no_sesi: row.sesi_ujian.no_sesi, jam_mulai: keJam(row.sesi_ujian.jam_mulai), jam_selesai: keJam(row.sesi_ujian.jam_selesai),
      tanggal: keTanggal(row.tanggal), id_mata_pelajaran: row.id_mata_pelajaran, kode_mapel: row.mata_pelajaran.kode_mapel,
      nama_mapel: row.mata_pelajaran.nama_mapel, tingkat: row.tingkat, program_keahlian: row.program_keahlian,
    }, 'Jadwal ujian ditambahkan');
  }

  async ubahJadwal(id: string, dto: UbahJadwalUjianDto, aktor: Aktor) {
    if (dto.id_sesi_ujian === undefined && dto.tanggal === undefined && dto.id_mata_pelajaran === undefined
      && dto.tingkat === undefined && dto.program_keahlian === undefined) {
      throw new BadRequestException('Tidak ada yang diubah');
    }
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.jadwalUjian.findUnique({ where: { id }, include: { periode_ujian: { select: { tgl_mulai: true, tgl_selesai: true } } } });
      if (!lama) throw new NotFoundException('Jadwal ujian tidak ditemukan');
      const tingkat = dto.tingkat ?? lama.tingkat;
      const peminatan = this.periksaKohort(tingkat, dto.program_keahlian !== undefined ? dto.program_keahlian : lama.program_keahlian);
      let tgl = lama.tanggal;
      if (dto.tanggal !== undefined) {
        const baru = tanggalSah(dto.tanggal);
        if (!baru) throw new UnprocessableEntityException([{ field: 'tanggal', message: 'Tanggal tidak valid' }]);
        const mulai = keTanggal(lama.periode_ujian.tgl_mulai);
        const selesai = keTanggal(lama.periode_ujian.tgl_selesai);
        if (dto.tanggal < mulai || dto.tanggal > selesai) {
          throw new UnprocessableEntityException([{ field: 'tanggal', message: `Tanggal harus dalam periode ujian (${mulai} s.d. ${selesai})` }]);
        }
        tgl = baru;
      }
      if (dto.id_sesi_ujian !== undefined) {
        const sesi = await tx.sesiUjian.findUnique({ where: { id: dto.id_sesi_ujian }, select: { id_periode_ujian: true } });
        if (!sesi || sesi.id_periode_ujian !== lama.id_periode_ujian) {
          throw new UnprocessableEntityException([{ field: 'id_sesi_ujian', message: 'Sesi ujian bukan milik periode ini' }]);
        }
      }
      if (dto.id_mata_pelajaran !== undefined && !(await tx.mataPelajaran.count({ where: { id: dto.id_mata_pelajaran } }))) {
        throw new NotFoundException('Mata pelajaran tidak ditemukan');
      }
      return tx.jadwalUjian.update({
        where: { id },
        data: {
          ...(dto.id_sesi_ujian !== undefined ? { id_sesi_ujian: dto.id_sesi_ujian } : {}),
          ...(dto.tanggal !== undefined ? { tanggal: tgl } : {}),
          ...(dto.id_mata_pelajaran !== undefined ? { id_mata_pelajaran: dto.id_mata_pelajaran } : {}),
          ...(dto.tingkat !== undefined ? { tingkat } : {}),
          ...(dto.program_keahlian !== undefined || dto.tingkat !== undefined ? { program_keahlian: peminatan } : {}),
        },
        include: {
          sesi_ujian: { select: { no_sesi: true, jam_mulai: true, jam_selesai: true } },
          mata_pelajaran: { select: { kode_mapel: true, nama_mapel: true } },
        },
      });
    });
    return ok<JadwalUjianBaris>({
      id: row.id, id_periode_ujian: row.id_periode_ujian, id_sesi_ujian: row.id_sesi_ujian,
      no_sesi: row.sesi_ujian.no_sesi, jam_mulai: keJam(row.sesi_ujian.jam_mulai), jam_selesai: keJam(row.sesi_ujian.jam_selesai),
      tanggal: keTanggal(row.tanggal), id_mata_pelajaran: row.id_mata_pelajaran, kode_mapel: row.mata_pelajaran.kode_mapel,
      nama_mapel: row.mata_pelajaran.nama_mapel, tingkat: row.tingkat, program_keahlian: row.program_keahlian,
    }, 'Jadwal ujian diperbarui');
  }

  async hapusJadwal(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.jadwalUjian.count({ where: { id } }))) throw new NotFoundException('Jadwal ujian tidak ditemukan');
      await tx.jadwalUjian.delete({ where: { id } });
    });
    return ok(null, 'Jadwal ujian dihapus');
  }

  // ─── Penempatan Peserta ──────────────────────────────────────────────────────────────────────

  /** `POST /ujian/penempatan/generate`: memanggil `sp_generate_penempatan` (SERIALIZABLE + retry) untuk seluruh peserta periode. */
  async generatePenempatan(dto: GeneratePenempatanDto, aktor: Aktor) {
    let terakhir: unknown;
    for (let coba = 1; coba <= MAKS_RETRY_SERIAL; coba++) {
      try {
        const hasil = await this.tenant.transaksi(aktor, async (tx) => {
          const [r] = await tx.$queryRaw<{ n: number }[]>`
            SELECT sp_generate_penempatan(${dto.id_periode_ujian}::uuid, ${dto.strategi}::varchar) AS n`;
          const [ru] = await tx.$queryRaw<{ ruang: number }[]>`
            SELECT count(DISTINCT id_ruang_ujian)::int AS ruang FROM peserta_ujian WHERE id_periode_ujian = ${dto.id_periode_ujian}::uuid`;
          return { peserta: Number(r?.n ?? 0), ruang: Number(ru?.ruang ?? 0) } satisfies GeneratePenempatanHasil;
        }, { isolationLevel: 'Serializable', timeout: BATAS_GENERATE_MS });
        return ok(hasil, `Penempatan dibuat untuk ${hasil.peserta} peserta di ${hasil.ruang} ruang (status DRAFT)`);
      } catch (e) {
        terakhir = e;
        if (!galatSerial(e) || coba === MAKS_RETRY_SERIAL) throw e;
      }
    }
    throw terakhir;
  }

  /** `GET /ujian/penempatan`: daftar peserta ujian berpaginasi (filter ruang, rombel, dan pencarian nama/NIS/no_peserta). */
  async daftarPenempatan(q: DaftarPenempatanQueryDto) {
    const db = this.tenant.db;
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const offset = (page - 1) * limit;
    const cari = q.search ? `%${q.search.replace(/[%_\\]/g, '\\$&')}%` : null;

    const hitungPromise = q.id_rombel
      ? db.$queryRaw<{ total: number }[]>`
          SELECT count(*)::int AS total
          FROM peserta_ujian pu
          JOIN periode_ujian p ON p.id = pu.id_periode_ujian
          JOIN siswa s ON s.id = pu.id_siswa
          LEFT JOIN LATERAL (
            SELECT ps.id_rombel
            FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = p.id_semester
            WHERE ps.id_siswa = pu.id_siswa
            ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1
          ) rm ON true
          WHERE pu.id_periode_ujian = ${q.id_periode_ujian}::uuid
            AND (${q.id_ruang_ujian ?? null}::uuid IS NULL OR pu.id_ruang_ujian = ${q.id_ruang_ujian ?? null}::uuid)
            AND rm.id_rombel = ${q.id_rombel}::uuid
            AND (${cari}::text IS NULL OR s.nama_lengkap ILIKE ${cari} ESCAPE '\\' OR s.nis ILIKE ${cari} ESCAPE '\\'
                 OR s.nisn ILIKE ${cari} ESCAPE '\\' OR pu.no_peserta ILIKE ${cari} ESCAPE '\\')`
      : db.$queryRaw<{ total: number }[]>`
          SELECT count(*)::int AS total
          FROM peserta_ujian pu
          JOIN siswa s ON s.id = pu.id_siswa
          WHERE pu.id_periode_ujian = ${q.id_periode_ujian}::uuid
            AND (${q.id_ruang_ujian ?? null}::uuid IS NULL OR pu.id_ruang_ujian = ${q.id_ruang_ujian ?? null}::uuid)
            AND (${cari}::text IS NULL OR s.nama_lengkap ILIKE ${cari} ESCAPE '\\' OR s.nis ILIKE ${cari} ESCAPE '\\'
                 OR s.nisn ILIKE ${cari} ESCAPE '\\' OR pu.no_peserta ILIKE ${cari} ESCAPE '\\')`;

    const rowsPromise = db.$queryRaw<PesertaUjianBaris[]>`
      SELECT pu.id, pu.id_periode_ujian, pu.id_siswa, s.nis, s.nisn, s.nama_lengkap,
             rm.id_rombel, rm.nama_rombel, pu.no_peserta, pu.id_ruang_ujian,
             rg.kode_ruangan, rg.nama_ruangan, pu.no_kursi::int AS no_kursi
      FROM peserta_ujian pu
      JOIN periode_ujian p ON p.id = pu.id_periode_ujian
      JOIN siswa s ON s.id = pu.id_siswa
      JOIN ruang_ujian ru ON ru.id = pu.id_ruang_ujian
      JOIN ruangan rg ON rg.id = ru.id_ruangan
      LEFT JOIN LATERAL (
        SELECT ps.id_rombel, r.nama_rombel
        FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = p.id_semester
        WHERE ps.id_siswa = pu.id_siswa
        ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1
      ) rm ON true
      WHERE pu.id_periode_ujian = ${q.id_periode_ujian}::uuid
        AND (${q.id_ruang_ujian ?? null}::uuid IS NULL OR pu.id_ruang_ujian = ${q.id_ruang_ujian ?? null}::uuid)
        AND (${q.id_rombel ?? null}::uuid IS NULL OR rm.id_rombel = ${q.id_rombel ?? null}::uuid)
        AND (${cari}::text IS NULL OR s.nama_lengkap ILIKE ${cari} ESCAPE '\\' OR s.nis ILIKE ${cari} ESCAPE '\\'
             OR s.nisn ILIKE ${cari} ESCAPE '\\' OR pu.no_peserta ILIKE ${cari} ESCAPE '\\')
      ORDER BY ru.urutan ASC, rg.kode_ruangan ASC, pu.no_kursi ASC
      LIMIT ${limit}::int OFFSET ${offset}::int`;

    const [[totalRow], rows] = await Promise.all([hitungPromise, rowsPromise]);

    return paged(rows.map((r) => ({ ...r, no_kursi: Number(r.no_kursi) })), page, limit, Number(totalRow?.total ?? 0));
  }

  /** `PUT /ujian/penempatan/pindah`: memindahkan peserta (atau menempatkan siswa pindahan baru) lewat `sp_pindah_peserta`. */
  async pindahPeserta(dto: PindahPesertaDto, aktor: Aktor) {
    const baris = await this.tenant.transaksi(aktor, async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM sp_pindah_peserta(${dto.id_periode_ujian}::uuid, ${dto.id_siswa}::uuid, ${dto.id_ruang_ujian}::uuid, ${dto.no_kursi}::int)`;
      const [row] = await tx.$queryRaw<PesertaUjianBaris[]>`
        SELECT pu.id, pu.id_periode_ujian, pu.id_siswa, s.nis, s.nisn, s.nama_lengkap,
               rm.id_rombel, rm.nama_rombel, pu.no_peserta, pu.id_ruang_ujian,
               rg.kode_ruangan, rg.nama_ruangan, pu.no_kursi::int AS no_kursi
        FROM peserta_ujian pu
        JOIN periode_ujian p ON p.id = pu.id_periode_ujian
        JOIN siswa s ON s.id = pu.id_siswa
        JOIN ruang_ujian ru ON ru.id = pu.id_ruang_ujian
        JOIN ruangan rg ON rg.id = ru.id_ruangan
        LEFT JOIN LATERAL (
          SELECT ps.id_rombel, r.nama_rombel
          FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = p.id_semester
          WHERE ps.id_siswa = pu.id_siswa
          ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1
        ) rm ON true
        WHERE pu.id_periode_ujian = ${dto.id_periode_ujian}::uuid AND pu.id_siswa = ${dto.id_siswa}::uuid`;
      return { ...row!, no_kursi: Number(row!.no_kursi) };
    });
    return ok(baris, `Peserta ${baris.nama_lengkap} dipindahkan ke ${baris.nama_ruangan} kursi ${baris.no_kursi}`);
  }

  /** `POST /ujian/penempatan/umumkan`: mengubah status penempatan dari DRAFT menjadi DIUMUMKAN lewat `sp_umumkan_penempatan`. */
  async umumkanPenempatan(dto: UmumkanPenempatanDto, aktor: Aktor) {
    const periode = await this.tenant.transaksi(aktor, async (tx) => {
      const [p] = await tx.$queryRaw<{ id: string; jenis_ujian: string; tgl_mulai: Date; tgl_selesai: Date; status_penempatan: string }[]>`
        SELECT id, jenis_ujian, tgl_mulai, tgl_selesai, status_penempatan FROM sp_umumkan_penempatan(${dto.id_periode_ujian}::uuid)`;
      return {
        id: p!.id, jenis_ujian: p!.jenis_ujian, tgl_mulai: keTanggal(p!.tgl_mulai),
        tgl_selesai: keTanggal(p!.tgl_selesai), status_penempatan: p!.status_penempatan,
      } satisfies PeriodeUjianRingkas;
    });
    return ok(periode, 'Penempatan peserta ujian diumumkan. Kartu ujian kini siap dicetak');
  }

  /** `GET /ujian/ruang/:id/daftar-hadir`: daftar peserta satu ruang ujian urut nomor kursi untuk pengawas. */
  async daftarHadirRuang(idRuangUjian: string) {
    const db = this.tenant.db;
    const ru = await db.ruangUjian.findUnique({
      where: { id: idRuangUjian },
      include: {
        ruangan: true,
        periode_ujian: { select: { id: true, id_semester: true, jenis_ujian: true, tgl_mulai: true, tgl_selesai: true, status_penempatan: true } },
        _count: { select: { peserta_ujian: true } },
      },
    });
    if (!ru) throw new NotFoundException('Ruang ujian tidak ditemukan');

    const peserta = await db.$queryRaw<PesertaUjianBaris[]>`
      SELECT pu.id, pu.id_periode_ujian, pu.id_siswa, s.nis, s.nisn, s.nama_lengkap,
             rm.id_rombel, rm.nama_rombel, pu.no_peserta, pu.id_ruang_ujian,
             rg.kode_ruangan, rg.nama_ruangan, pu.no_kursi::int AS no_kursi
      FROM peserta_ujian pu
      JOIN siswa s ON s.id = pu.id_siswa
      JOIN ruang_ujian rju ON rju.id = pu.id_ruang_ujian
      JOIN ruangan rg ON rg.id = rju.id_ruangan
      LEFT JOIN LATERAL (
        SELECT ps.id_rombel, r.nama_rombel
        FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel AND r.id_semester = ${ru.periode_ujian.id_semester}::uuid
        WHERE ps.id_siswa = pu.id_siswa
        ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1
      ) rm ON true
      WHERE pu.id_ruang_ujian = ${idRuangUjian}::uuid
      ORDER BY pu.no_kursi ASC`;

    const hasil: DaftarHadirRuang = {
      periode: {
        id: ru.periode_ujian.id, jenis_ujian: ru.periode_ujian.jenis_ujian,
        tgl_mulai: keTanggal(ru.periode_ujian.tgl_mulai), tgl_selesai: keTanggal(ru.periode_ujian.tgl_selesai),
        status_penempatan: ru.periode_ujian.status_penempatan,
      },
      ruang: {
        id: ru.id, id_periode_ujian: ru.id_periode_ujian, id_ruangan: ru.id_ruangan,
        kode_ruangan: ru.ruangan.kode_ruangan, nama_ruangan: ru.ruangan.nama_ruangan, lantai: ru.ruangan.lantai,
        kapasitas_ruangan: ru.ruangan.kapasitas, kapasitas_ujian: ru.kapasitas_ujian, urutan: ru.urutan, jumlah_peserta: ru._count.peserta_ujian,
      },
      peserta: peserta.map((p) => ({ ...p, no_kursi: Number(p.no_kursi) })),
    };
    return ok(hasil);
  }

  // ─── Pengawas Ujian ──────────────────────────────────────────────────────────────────────────

  async daftarPengawas(q: DaftarPengawasQueryDto, user: AuthUser) {
    const db = this.tenant.db;
    const tgl = q.tanggal ? tanggalSah(q.tanggal) : undefined;
    if (q.tanggal && !tgl) throw new UnprocessableEntityException([{ field: 'tanggal', message: 'Tanggal tidak valid' }]);
    const lihatSemua = hasRole(user, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'], this.tenant.jenjang);
    let idGuruFilter: string | undefined;
    if (!lihatSemua) {
      const g = await db.guru.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
      if (!g) return ok<PengawasUjianBaris[]>([]);
      idGuruFilter = g.id;
    }
    const rows = await db.pengawasUjian.findMany({
      where: {
        id_periode_ujian: q.id_periode_ujian,
        ...(tgl ? { tanggal: tgl } : {}),
        ...(q.id_ruang_ujian ? { id_ruang_ujian: q.id_ruang_ujian } : {}),
        ...(idGuruFilter ? { id_guru: idGuruFilter } : {}),
      },
      include: {
        ruang_ujian: { include: { ruangan: { select: { kode_ruangan: true, nama_ruangan: true } } } },
        sesi_ujian: { select: { no_sesi: true, jam_mulai: true, jam_selesai: true } },
        guru: { select: { nama_lengkap: true } },
      },
      orderBy: [{ tanggal: 'asc' }, { sesi_ujian: { no_sesi: 'asc' } }, { ruang_ujian: { urutan: 'asc' } }],
    });
    return ok(rows.map((p): PengawasUjianBaris => ({
      id: p.id, id_periode_ujian: p.id_periode_ujian, id_ruang_ujian: p.id_ruang_ujian,
      kode_ruangan: p.ruang_ujian.ruangan.kode_ruangan, nama_ruangan: p.ruang_ujian.ruangan.nama_ruangan,
      id_sesi_ujian: p.id_sesi_ujian, no_sesi: p.sesi_ujian.no_sesi,
      jam_mulai: keJam(p.sesi_ujian.jam_mulai), jam_selesai: keJam(p.sesi_ujian.jam_selesai),
      tanggal: keTanggal(p.tanggal), id_guru: p.id_guru, nama_guru: p.guru.nama_lengkap,
    })));
  }

  async buatPengawas(dto: BuatPengawasUjianDto, aktor: Aktor) {
    const tgl = tanggalSah(dto.tanggal);
    if (!tgl) throw new UnprocessableEntityException([{ field: 'tanggal', message: 'Tanggal tidak valid' }]);
    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const periode = await tx.periodeUjian.findUnique({ where: { id: dto.id_periode_ujian }, select: { tgl_mulai: true, tgl_selesai: true } });
      if (!periode) throw new NotFoundException('Periode ujian tidak ditemukan');
      const mulai = keTanggal(periode.tgl_mulai);
      const selesai = keTanggal(periode.tgl_selesai);
      if (dto.tanggal < mulai || dto.tanggal > selesai) {
        throw new UnprocessableEntityException([{ field: 'tanggal', message: `Tanggal harus dalam periode ujian (${mulai} s.d. ${selesai})` }]);
      }
      const guru = await tx.guru.findFirst({ where: { id: dto.id_guru, deleted_at: null, is_active: true }, select: { id: true } });
      if (!guru) throw new NotFoundException('Guru aktif tidak ditemukan');
      return tx.pengawasUjian.create({
        data: {
          id_periode_ujian: dto.id_periode_ujian, id_ruang_ujian: dto.id_ruang_ujian,
          id_sesi_ujian: dto.id_sesi_ujian, tanggal: tgl, id_guru: dto.id_guru,
        },
        include: {
          ruang_ujian: { include: { ruangan: { select: { kode_ruangan: true, nama_ruangan: true } } } },
          sesi_ujian: { select: { no_sesi: true, jam_mulai: true, jam_selesai: true } },
          guru: { select: { nama_lengkap: true } },
        },
      });
    });
    return ok<PengawasUjianBaris>({
      id: row.id, id_periode_ujian: row.id_periode_ujian, id_ruang_ujian: row.id_ruang_ujian,
      kode_ruangan: row.ruang_ujian.ruangan.kode_ruangan, nama_ruangan: row.ruang_ujian.ruangan.nama_ruangan,
      id_sesi_ujian: row.id_sesi_ujian, no_sesi: row.sesi_ujian.no_sesi,
      jam_mulai: keJam(row.sesi_ujian.jam_mulai), jam_selesai: keJam(row.sesi_ujian.jam_selesai),
      tanggal: keTanggal(row.tanggal), id_guru: row.id_guru, nama_guru: row.guru.nama_lengkap,
    }, 'Pengawas ujian ditambahkan');
  }

  async hapusPengawas(id: string, aktor: Aktor) {
    await this.tenant.transaksi(aktor, async (tx) => {
      if (!(await tx.pengawasUjian.count({ where: { id } }))) throw new NotFoundException('Pengawas ujian tidak ditemukan');
      await tx.pengawasUjian.delete({ where: { id } });
    });
    return ok(null, 'Pengawas ujian dihapus');
  }

  // ─── Jadwal Ujian Saya ───────────────────────────────────────────────────────────────────────

  async jadwalSaya(q: JadwalUjianSayaQueryDto, user: AuthUser) {
    const db = this.tenant.db;
    const jenjang = this.tenant.jenjang;
    const periode = await this.muatPeriode(db, q.id_periode_ujian);

    if (hasRole(user, ['GURU', 'WALI_KELAS'], jenjang) && !hasRole(user, ['SISWA', 'ORANG_TUA'], jenjang)) {
      const pengawasan = (await this.daftarPengawas({ id_periode_ujian: periode.id }, user)).data;
      return ok<JadwalUjianSaya>({ periode, peserta: null, jadwal: [], pengawasan });
    }

    const idSiswa = await siswaMilikUser(db, q.id_siswa, user, jenjang, []);
    const [kelompok] = await db.$queryRaw<{ tingkat: string; program_keahlian: string | null }[]>`
      SELECT k.tingkat, k.program_keahlian
      FROM penempatan_siswa ps JOIN rombel r ON r.id = ps.id_rombel JOIN kelas k ON k.id = r.id_kelas
      JOIN periode_ujian p ON p.id = ${periode.id}::uuid AND p.id_semester = r.id_semester
      WHERE ps.id_siswa = ${idSiswa}::uuid
      ORDER BY (ps.status = 'AKTIF') DESC, ps.created_at DESC LIMIT 1`;

    const jadwal = kelompok
      ? await db.$queryRaw<{ tanggal: Date; no_sesi: number; jam_mulai: Date; jam_selesai: Date; mata_pelajaran: string }[]>`
          SELECT j.tanggal, su.no_sesi, su.jam_mulai, su.jam_selesai, mp.nama_mapel AS mata_pelajaran
          FROM jadwal_ujian j JOIN sesi_ujian su ON su.id = j.id_sesi_ujian JOIN mata_pelajaran mp ON mp.id = j.id_mata_pelajaran
          WHERE j.id_periode_ujian = ${periode.id}::uuid AND j.tingkat = ${kelompok.tingkat}
            AND COALESCE(j.program_keahlian, '') = COALESCE(${kelompok.program_keahlian}::varchar, '')
          ORDER BY j.tanggal, su.no_sesi`
      : [];

    let peserta: JadwalUjianSaya['peserta'] = null;
    if (periode.status_penempatan === 'DIUMUMKAN') {
      const [pu] = await db.$queryRaw<{
        no_peserta: string; no_kursi: number | null; kode_ruangan: string | null; nama_ruangan: string | null; lantai: string | null;
      }[]>`
        SELECT pu.no_peserta, pu.no_kursi, r.kode_ruangan, r.nama_ruangan, r.lantai
        FROM peserta_ujian pu LEFT JOIN ruang_ujian ru ON ru.id = pu.id_ruang_ujian LEFT JOIN ruangan r ON r.id = ru.id_ruangan
        WHERE pu.id_periode_ujian = ${periode.id}::uuid AND pu.id_siswa = ${idSiswa}::uuid`;
      if (pu) {
        peserta = {
          no_peserta: pu.no_peserta,
          ruang: pu.kode_ruangan ? { kode_ruangan: pu.kode_ruangan, nama_ruangan: pu.nama_ruangan ?? pu.kode_ruangan, lantai: pu.lantai } : null,
          no_kursi: pu.no_kursi,
        };
      }
    }

    return ok<JadwalUjianSaya>({
      periode,
      peserta,
      jadwal: jadwal.map((j): JadwalUjianKartu => ({
        tanggal: keTanggal(j.tanggal), no_sesi: j.no_sesi, jam_mulai: keJam(j.jam_mulai),
        jam_selesai: keJam(j.jam_selesai), mata_pelajaran: j.mata_pelajaran,
      })),
      pengawasan: [],
    });
  }

  // ─── Helper ──────────────────────────────────────────────────────────────────────────────────

  private periksaKohort(tingkat: string, programKeahlian: string | null | undefined): string | null {
    const jenjang = this.tenant.jenjang;
    const sah = TINGKAT_JENJANG[jenjang];
    if (!sah.includes(tingkat)) {
      throw new UnprocessableEntityException([{ field: 'tingkat', message: `Tingkat untuk ${jenjang} harus salah satu dari: ${sah.join(', ')}` }]);
    }
    if (adalahSmk(jenjang)) {
      if (!programKeahlian) {
        throw new UnprocessableEntityException([{ field: 'program_keahlian', message: `program_keahlian wajib diisi untuk ${jenjang}` }]);
      }
      return programKeahlian;
    }
    if (programKeahlian) {
      throw new UnprocessableEntityException([{ field: 'program_keahlian', message: `program_keahlian hanya untuk jenjang SMK` }]);
    }
    return null;
  }

  private async muatPeriode(db: Pick<Db, 'periodeUjian'>, id: string | undefined): Promise<PeriodeUjianRingkas> {
    const p = await db.periodeUjian.findFirst({
      where: id ? { id } : { is_active: true },
      orderBy: { tgl_mulai: 'desc' },
      select: { id: true, jenis_ujian: true, tgl_mulai: true, tgl_selesai: true, status_penempatan: true },
    });
    if (!p) throw new NotFoundException(id ? 'Periode ujian tidak ditemukan' : 'Belum ada periode ujian aktif');
    return { ...p, tgl_mulai: keTanggal(p.tgl_mulai), tgl_selesai: keTanggal(p.tgl_selesai) };
  }
}
