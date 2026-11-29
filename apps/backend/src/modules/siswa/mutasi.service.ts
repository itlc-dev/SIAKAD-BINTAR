import {
  BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException,
} from '@nestjs/common';
import {
  validasiUsiaSiswa, type HapusMutasiSiswaResult, type Jenjang, type JenisMutasi, type MutasiSiswa, type Siswa,
  type StatusMutasiKeluar,
} from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { AkunSiswaService } from './akun-siswa.service';
import type { CreateMutasiSiswaDto, ListMutasiSiswaQueryDto, UpdateMutasiSiswaDto } from './mutasi.dto';
import type { CreateSiswaDto } from './siswa.dto';
import { bentrokUnik, keTanggal, parseTanggal } from './tanggal';

const PERAN_SEMUA = ['SUPER_ADMIN', 'ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU_BK'] as const;
const MAKS_ATRIBUT_BYTE = 8 * 1024;
const PESAN_MUTASI_TIDAK_ADA = 'Data mutasi siswa tidak ditemukan';

const sertakanRelasi = {
  siswa: {
    select: {
      id: true,
      nisn: true,
      nis: true,
      nama_lengkap: true,
      jenis_kelamin: true,
      status_siswa: true,
    },
  },
  semester: {
    select: {
      id: true,
      nama: true,
      semester_ke: true,
      id_tahun_ajaran: true,
      tahun_ajaran: { select: { kode: true, nama: true } },
    },
  },
} satisfies Prisma.MutasiSiswaInclude;

type BarisMutasi = Prisma.MutasiSiswaGetPayload<{ include: typeof sertakanRelasi }>;

const keMutasi = (m: BarisMutasi): MutasiSiswa => ({
  id: m.id,
  id_siswa: m.id_siswa,
  id_semester: m.id_semester,
  jenis: m.jenis as JenisMutasi,
  tanggal: keTanggal(m.tanggal),
  sekolah_asal_tujuan: m.sekolah_asal_tujuan,
  alasan: m.alasan,
  no_surat: m.no_surat,
  created_at: m.created_at.toISOString(),
  updated_at: m.updated_at.toISOString(),
  siswa: {
    id: m.siswa.id,
    nisn: m.siswa.nisn,
    nis: m.siswa.nis,
    nama_lengkap: m.siswa.nama_lengkap,
    jenis_kelamin: m.siswa.jenis_kelamin as Siswa['jenis_kelamin'],
    status_siswa: m.siswa.status_siswa,
  },
  semester: m.semester
    ? {
        id: m.semester.id,
        nama: m.semester.nama,
        semester_ke: m.semester.semester_ke,
        id_tahun_ajaran: m.semester.id_tahun_ajaran,
        kode_tahun_ajaran: m.semester.tahun_ajaran.kode,
        nama_tahun_ajaran: m.semester.tahun_ajaran.nama,
      }
    : null,
});

function parseTanggalWajib(nilai: string, namaField: string): Date {
  const dt = parseTanggal(nilai);
  if (!dt) throw new UnprocessableEntityException(`${namaField} tidak ada di kalender`);
  return dt;
}

function validasiTanggalLahir(s: string, jenjang: Jenjang, tahunMasuk?: string | null): Date {
  const d = parseTanggal(s);
  if (!d) throw new UnprocessableEntityException('tanggal_lahir tidak ada di kalender');
  if (d > new Date()) throw new UnprocessableEntityException('tanggal_lahir tidak boleh di masa depan');
  const galatUsia = validasiUsiaSiswa(s, jenjang, tahunMasuk);
  if (galatUsia) throw new UnprocessableEntityException(galatUsia);
  return d;
}

function periksaAtribut(a: Record<string, unknown> | undefined) {
  if (a !== undefined && Buffer.byteLength(JSON.stringify(a)) > MAKS_ATRIBUT_BYTE) {
    throw new UnprocessableEntityException('atribut_spesifik melebihi 8 KB');
  }
}

@Injectable()
export class MutasiService {
  constructor(private readonly tenant: TenantPrisma, private readonly akun: AkunSiswaService) {}

  /** Saringan hak baca: peran manajemen melihat semua; WALI_KELAS hanya siswa di rombel yang diwalikannya. */
  private batasanSiswa(user: AuthUser): Prisma.SiswaWhereInput {
    if (hasRole(user, [...PERAN_SEMUA], this.tenant.jenjang)) return { deleted_at: null };
    return {
      deleted_at: null,
      penempatan_siswa: { some: { rombel: { wali_kelas: { id_user: user.sub } } } },
    };
  }

  async list(q: ListMutasiSiswaQueryDto, user: AuthUser) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const dari = q.tanggal_dari ? parseTanggalWajib(q.tanggal_dari, 'tanggal_dari') : undefined;
    const sampai = q.tanggal_sampai ? parseTanggalWajib(q.tanggal_sampai, 'tanggal_sampai') : undefined;
    if (dari && sampai && dari > sampai) {
      throw new UnprocessableEntityException('tanggal_dari tidak boleh sesudah tanggal_sampai');
    }

    const tanggalFilter: Prisma.DateTimeFilter = {
      ...(dari ? { gte: dari } : {}),
      ...(sampai ? { lte: sampai } : {}),
    };

    const where: Prisma.MutasiSiswaWhereInput = {
      siswa: this.batasanSiswa(user),
      ...(q.jenis ? { jenis: q.jenis } : {}),
      ...(q.id_semester ? { id_semester: q.id_semester } : {}),
      ...(q.id_tahun_ajaran ? { semester: { is: { id_tahun_ajaran: q.id_tahun_ajaran } } } : {}),
      ...(q.id_siswa ? { id_siswa: q.id_siswa } : {}),
      ...(dari || sampai ? { tanggal: tanggalFilter } : {}),
      ...(q.q
        ? {
            OR: [
              { siswa: { nama_lengkap: { contains: q.q, mode: 'insensitive' } } },
              { siswa: { nisn: { startsWith: q.q } } },
              { siswa: { nis: { startsWith: q.q } } },
              { no_surat: { contains: q.q, mode: 'insensitive' } },
              { sekolah_asal_tujuan: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.mutasiSiswa.findMany({
        where,
        include: sertakanRelasi,
        orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.mutasiSiswa.count({ where }),
    ]);

    return paged(rows.map(keMutasi), page, limit, total);
  }

  async detail(id: string, user: AuthUser) {
    const row = await this.tenant.db.mutasiSiswa.findFirst({
      where: { id, siswa: this.batasanSiswa(user) },
      include: sertakanRelasi,
    });
    if (!row) throw new NotFoundException(PESAN_MUTASI_TIDAK_ADA);
    return ok(keMutasi(row));
  }

  /**
   * Mencatat mutasi siswa (`MASUK` atau `KELUAR`) dalam satu transaksi tenant.
   * - `KELUAR`: mengunci baris `siswa`, memvalidasi status `AKTIF`, memperbarui `siswa.status_siswa` dan menutup
   *   seluruh `penempatan_siswa` berstatus `AKTIF` (serta menghitung ulang `rombel.jumlah_siswa`).
   * - `MASUK`: mendukung `id_siswa` yang sudah terdaftar (mengaktifkan kembali bila sebelumnya `PINDAH`/`KELUAR`)
   *   atau `siswa_baru` (membuat akun + data `siswa` berstatus `AKTIF` sekaligus dalam transaksi yang sama).
   */
  async buat(dto: CreateMutasiSiswaDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const tanggal = parseTanggalWajib(dto.tanggal, 'tanggal');

    let tanggalLahirBaru: Date | undefined;
    if (dto.jenis === 'KELUAR') {
      if (dto.siswa_baru !== undefined && dto.siswa_baru !== null) {
        throw new UnprocessableEntityException('siswa_baru hanya berlaku untuk mutasi MASUK');
      }
      if (!dto.id_siswa) {
        throw new UnprocessableEntityException('Mutasi KELUAR wajib mengisi id_siswa');
      }
    } else {
      if (dto.status_keluar !== undefined && dto.status_keluar !== null) {
        throw new UnprocessableEntityException('status_keluar hanya berlaku untuk mutasi KELUAR');
      }
      if (dto.id_siswa && dto.siswa_baru) {
        throw new UnprocessableEntityException('Pilih salah satu: id_siswa atau siswa_baru, tidak boleh keduanya');
      }
      if (!dto.id_siswa && !dto.siswa_baru) {
        throw new UnprocessableEntityException('Mutasi MASUK wajib mengisi id_siswa atau siswa_baru');
      }
      if (dto.siswa_baru) {
        tanggalLahirBaru = validasiTanggalLahir(dto.siswa_baru.tanggal_lahir, jenjang, dto.siswa_baru.tahun_masuk);
        periksaAtribut(dto.siswa_baru.atribut_spesifik);
      }
    }

    try {
      const row = await this.tenant.transaksi(aktor, async (tx) => {
        const idSemester = await this.tentukanSemester(tx, dto.id_semester);
        let idSiswa: string;

        if (dto.jenis === 'KELUAR') {
          const targetId = dto.id_siswa!;
          const siswa = await this.kunciSiswa(tx, targetId);
          if (siswa.status_siswa !== 'AKTIF') {
            throw new ConflictException(`Siswa berstatus ${siswa.status_siswa}, hanya siswa AKTIF yang dapat dimutasi keluar`);
          }
          const statusTujuan: StatusMutasiKeluar = dto.status_keluar ?? (dto.sekolah_asal_tujuan ? 'PINDAH' : 'KELUAR');
          await tx.siswa.update({ where: { id: siswa.id }, data: { status_siswa: statusTujuan } });

          const aktif = await tx.penempatanSiswa.findMany({
            where: { id_siswa: siswa.id, status: 'AKTIF' },
            select: { id_rombel: true },
          });
          if (aktif.length) {
            await tx.penempatanSiswa.updateMany({
              where: { id_siswa: siswa.id, status: 'AKTIF' },
              data: { status: statusTujuan },
            });
            for (const idRombel of new Set(aktif.map((p) => p.id_rombel))) {
              const jumlah = await tx.penempatanSiswa.count({ where: { id_rombel: idRombel, status: 'AKTIF' } });
              await tx.rombel.update({ where: { id: idRombel }, data: { jumlah_siswa: jumlah } });
            }
          }
          idSiswa = siswa.id;
        } else if (dto.id_siswa) {
          const siswa = await this.kunciSiswa(tx, dto.id_siswa);
          if (siswa.status_siswa === 'LULUS') {
            throw new ConflictException('Siswa berstatus LULUS tidak dapat dicatat mutasi masuk');
          }
          if (siswa.status_siswa !== 'AKTIF') {
            await tx.siswa.update({ where: { id: siswa.id }, data: { status_siswa: 'AKTIF' } });
          }
          idSiswa = siswa.id;
        } else {
          idSiswa = await this.buatSiswaBaru(tx, jenjang, dto.siswa_baru!, tanggalLahirBaru!);
        }

        return tx.mutasiSiswa.create({
          data: {
            id_siswa: idSiswa,
            id_semester: idSemester,
            jenis: dto.jenis,
            tanggal,
            sekolah_asal_tujuan: dto.sekolah_asal_tujuan ?? null,
            alasan: dto.alasan ?? null,
            no_surat: dto.no_surat ?? null,
          },
          include: sertakanRelasi,
        });
      });

      const pesan = dto.jenis === 'MASUK' ? 'Mutasi masuk dicatat' : 'Mutasi keluar dicatat';
      return ok(keMutasi(row), pesan);
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException('NISN, NIS, atau akun siswa sudah dipakai');
      throw e;
    }
  }

  /** Memperbarui metadata catatan mutasi (tanggal, semester, sekolah asal/tujuan, alasan, nomor surat). */
  async ubah(id: string, dto: UpdateMutasiSiswaDto, aktor: Aktor) {
    const tanggal = dto.tanggal !== undefined ? parseTanggalWajib(dto.tanggal, 'tanggal') : undefined;
    const data: Prisma.MutasiSiswaUncheckedUpdateInput = {
      ...(dto.id_semester !== undefined ? { id_semester: dto.id_semester } : {}),
      ...(tanggal !== undefined ? { tanggal } : {}),
      ...(dto.sekolah_asal_tujuan !== undefined ? { sekolah_asal_tujuan: dto.sekolah_asal_tujuan } : {}),
      ...(dto.alasan !== undefined ? { alasan: dto.alasan } : {}),
      ...(dto.no_surat !== undefined ? { no_surat: dto.no_surat } : {}),
    };
    if (Object.keys(data).length === 0) throw new BadRequestException('Tidak ada field yang diubah');

    const row = await this.tenant.transaksi(aktor, async (tx) => {
      const lama = await tx.mutasiSiswa.findFirst({
        where: { id, siswa: { deleted_at: null } },
        select: { id: true },
      });
      if (!lama) throw new NotFoundException(PESAN_MUTASI_TIDAK_ADA);
      if (typeof dto.id_semester === 'string') {
        await this.pastikanSemesterAda(tx, dto.id_semester);
      }
      return tx.mutasiSiswa.update({
        where: { id },
        data,
        include: sertakanRelasi,
      });
    });

    return ok(keMutasi(row), 'Data mutasi diperbarui');
  }

  /**
   * Menghapus catatan mutasi (dicatat trigger audit `35_audit.sql` lengkap dengan snapshot `OLD`).
   * Bila yang dihapus adalah mutasi `KELUAR` dan siswa tidak memiliki mutasi `KELUAR` terakhir lainnya,
   * status siswa (`PINDAH`/`KELUAR`) dikembalikan ke `AKTIF` (penempatan rombel tidak otomatis diaktifkan
   * kembali agar tidak bentrok nomor urut atau kapasitas; siswa dapat ditempatkan ulang lewat rombel).
   */
  async hapus(id: string, aktor: Aktor) {
    const hasil = await this.tenant.transaksi(aktor, async (tx): Promise<HapusMutasiSiswaResult> => {
      const mutasi = await tx.mutasiSiswa.findFirst({
        where: { id, siswa: { deleted_at: null } },
        select: { id: true, id_siswa: true, jenis: true },
      });
      if (!mutasi) throw new NotFoundException(PESAN_MUTASI_TIDAK_ADA);

      const siswa = await this.kunciSiswa(tx, mutasi.id_siswa);
      await tx.mutasiSiswa.delete({ where: { id } });

      let dipulihkan = false;
      if (
        mutasi.jenis === 'KELUAR' &&
        (siswa.status_siswa === 'PINDAH' || siswa.status_siswa === 'KELUAR' || siswa.status_siswa === 'DIKELUARKAN')
      ) {
        const terakhir = await tx.mutasiSiswa.findFirst({
          where: { id_siswa: mutasi.id_siswa },
          orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }, { id: 'desc' }],
          select: { jenis: true },
        });
        if (!terakhir || terakhir.jenis === 'MASUK') {
          await tx.siswa.update({ where: { id: mutasi.id_siswa }, data: { status_siswa: 'AKTIF' } });
          dipulihkan = true;
        }
      }

      return { id: mutasi.id, id_siswa: mutasi.id_siswa, status_siswa_dipulihkan: dipulihkan };
    });

    const pesan = hasil.status_siswa_dipulihkan
      ? 'Mutasi dihapus dan status siswa dikembalikan ke AKTIF'
      : 'Mutasi dihapus';
    return ok(hasil, pesan);
  }

  private async kunciSiswa(tx: Prisma.TransactionClient, idSiswa: string): Promise<{ id: string; status_siswa: string }> {
    const [siswa] = await tx.$queryRaw<{ id: string; status_siswa: string }[]>`
      SELECT id, status_siswa FROM siswa WHERE id = ${idSiswa}::uuid AND deleted_at IS NULL FOR UPDATE`;
    if (!siswa) throw new NotFoundException('Siswa tidak ditemukan');
    return siswa;
  }

  private async pastikanSemesterAda(tx: Prisma.TransactionClient, idSemester: string): Promise<void> {
    const sem = await tx.semester.findUnique({ where: { id: idSemester }, select: { id: true } });
    if (!sem) throw new UnprocessableEntityException('Semester tidak ditemukan');
  }

  private async tentukanSemester(tx: Prisma.TransactionClient, idSemester: string | null | undefined): Promise<string | null> {
    if (idSemester === null) return null;
    if (idSemester !== undefined) {
      await this.pastikanSemesterAda(tx, idSemester);
      return idSemester;
    }
    const aktif = await tx.semester.findFirst({ where: { is_active: true }, select: { id: true } });
    return aktif?.id ?? null;
  }

  private async buatSiswaBaru(tx: Prisma.TransactionClient, jenjang: Jenjang, dto: CreateSiswaDto, lahir: Date): Promise<string> {
    if (await tx.siswa.findFirst({ where: { nisn: dto.nisn, deleted_at: null }, select: { id: true } })) {
      throw new ConflictException('NISN sudah terdaftar');
    }
    if (await tx.siswa.findFirst({ where: { nis: dto.nis, deleted_at: null }, select: { id: true } })) {
      throw new ConflictException('NIS sudah dipakai');
    }
    if (dto.kode_wilayah) {
      const ada = await tx.$queryRaw<{ kode: string }[]>`
        SELECT kode FROM schema_yayasan.wilayah WHERE kode = ${dto.kode_wilayah} AND tingkat = 4 LIMIT 1`;
      if (!ada.length) throw new UnprocessableEntityException('kode_wilayah tidak ditemukan (harus desa atau kelurahan)');
    }
    const idUser = await this.akun.buat(tx, {
      jenjang,
      nisn: dto.nisn,
      nama_lengkap: dto.nama_lengkap,
      no_hp: dto.no_hp,
      email: dto.email,
    });
    const siswaBaru = await tx.siswa.create({
      data: {
        id_user: idUser,
        nisn: dto.nisn,
        nis: dto.nis,
        nama_lengkap: dto.nama_lengkap,
        nama_panggilan: dto.nama_panggilan ?? null,
        tempat_lahir: dto.tempat_lahir ?? null,
        tanggal_lahir: lahir,
        jenis_kelamin: dto.jenis_kelamin,
        agama: dto.agama ?? null,
        alamat: dto.alamat ?? null,
        kode_wilayah: dto.kode_wilayah ?? null,
        no_hp: dto.no_hp ?? null,
        email: dto.email?.toLowerCase() ?? null,
        status_siswa: 'AKTIF',
        tahun_masuk: dto.tahun_masuk ?? null,
        atribut_spesifik: (dto.atribut_spesifik ?? {}) as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    return siswaBaru.id;
  }
}
