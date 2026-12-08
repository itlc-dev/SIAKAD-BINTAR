import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  JENJANG_LIST,
  type Jenjang,
  type PengaduanDetail,
  type PengaduanItem,
  type PengaduanResponItem,
  type PrioritasPengaduan,
  type StatusPengaduan,
  type TipeResponPengaduan,
  type TujuanPengaduan,
} from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { hasRole, type AuthUser } from '../../common/guards/access';
import type { Prisma } from '../../generated/jenjang';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type {
  CreatePengaduanDto,
  CreateResponPengaduanDto,
  EskalasiPengaduanDto,
  ListPengaduanQueryDto,
  ListPengaduanYayasanQueryDto,
  UpdateStatusPengaduanDto,
} from './pengaduan.dto';

type PeranPenangan = 'SUPER_ADMIN' | 'YAYASAN' | 'UNIT_ADMIN' | 'BK' | 'PELAPOR';

type BarisPengaduanRingkas = Prisma.PengaduanGetPayload<{
  include: {
    penanganan: { select: { nama_lengkap: true } };
    pengaduan_respon: { select: { tipe_respon: true } };
  };
}>;

type BarisPengaduanDetail = Prisma.PengaduanGetPayload<{
  include: {
    penanganan: { select: { nama_lengkap: true } };
    pengaduan_respon: true;
  };
}>;

const PESAN_TIDAK_ADA = 'Pengaduan tidak ditemukan';

function peranPenangan(user: AuthUser, jenjang: Jenjang): PeranPenangan {
  if (hasRole(user, ['SUPER_ADMIN'], jenjang)) return 'SUPER_ADMIN';
  if (hasRole(user, ['YAYASAN'])) return 'YAYASAN';
  if (hasRole(user, ['ADMIN_JENJANG', 'KEPALA_SEKOLAH'], jenjang)) return 'UNIT_ADMIN';
  if (hasRole(user, ['GURU_BK'], jenjang)) return 'BK';
  return 'PELAPOR';
}

function kePengaduanItem(
  row: {
    id: string;
    id_pelapor: string;
    id_penanganan: string | null;
    jenis_pengaduan: string;
    tujuan_pengaduan: string;
    subjek: string;
    isi_pengaduan: string;
    prioritas: string;
    status: string;
    is_anonim: boolean;
    created_at: Date;
    updated_at: Date;
    penanganan?: { nama_lengkap: string } | null;
  },
  jenjang: Jenjang,
  opsi: {
    namaPelapor: string | null;
    jumlahRespon: number;
    sudahDieskalasi: boolean;
    untukPelaporSendiri: boolean;
  },
): PengaduanItem {
  // Aturan inti privasi (ADM-39, YAY-06, schema.prisma): jika is_anonim, identitas pelapor tidak pernah dikirim ke penangan.
  const sembunyikanPelapor = row.is_anonim && !opsi.untukPelaporSendiri;
  return {
    id: row.id,
    jenjang,
    jenis_pengaduan: row.jenis_pengaduan,
    tujuan_pengaduan: row.tujuan_pengaduan as TujuanPengaduan,
    subjek: row.subjek,
    isi_pengaduan: row.isi_pengaduan,
    prioritas: row.prioritas as PrioritasPengaduan,
    status: row.status as StatusPengaduan,
    is_anonim: row.is_anonim,
    sudah_dieskalasi: opsi.sudahDieskalasi,
    id_pelapor: sembunyikanPelapor ? null : row.id_pelapor,
    nama_pelapor: sembunyikanPelapor ? null : opsi.namaPelapor,
    id_penanganan: row.id_penanganan,
    nama_penanganan: row.penanganan?.nama_lengkap ?? null,
    jumlah_respon: opsi.jumlahRespon,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

/**
 * Layanan Modul Pengaduan (F4-03 / N8 / R12; layar ADM-39, SO-06, YAY-06).
 * - Semua penulisan melewati `tenant.transaksi(aktor, ...)`.
 * - Jika `is_anonim = true`, `id_pelapor` dan `nama_pelapor` tidak pernah dikirim ke penangan (`null`).
 * - Pengaduan langsung ke `YAYASAN` hanya dapat dibaca dan ditangani oleh `YAYASAN` atau `SUPER_ADMIN`.
 */
@Injectable()
export class PengaduanService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly manager: PrismaManager,
  ) {}

  /** Mengambil nama pengguna dari `schema_yayasan.users` dalam satu batch query. */
  private async petaNamaUser(ids: string[]): Promise<Map<string, string>> {
    const unik = [...new Set(ids.filter(Boolean))];
    if (!unik.length) return new Map();
    const pengguna = await this.tenant.yayasan.user.findMany({
      where: { id: { in: unik } },
      select: { id: true, nama_lengkap: true },
    });
    return new Map(pengguna.map((u) => [u.id, u.nama_lengkap]));
  }

  /** Memastikan penangan berhak memodifikasi (balas, ubah status, eskalasi) suatu pengaduan. */
  private cekBolehKelola(row: { tujuan_pengaduan: string }, peran: PeranPenangan) {
    if (peran === 'SUPER_ADMIN') return;
    if (peran === 'YAYASAN') {
      if (row.tujuan_pengaduan !== 'YAYASAN') {
        throw new ForbiddenException('Pengurus Yayasan hanya dapat menangani pengaduan tujuan Yayasan');
      }
      return;
    }
    if (row.tujuan_pengaduan === 'YAYASAN') {
      throw new ForbiddenException('Pengaduan tujuan Yayasan hanya dapat ditangani oleh Pengurus Yayasan atau Super Admin');
    }
    if (peran === 'BK' && row.tujuan_pengaduan !== 'BK') {
      throw new ForbiddenException('Guru BK hanya dapat menangani pengaduan tujuan BK');
    }
    if (peran === 'PELAPOR') {
      throw new ForbiddenException('Anda tidak berhak menangani pengaduan ini');
    }
  }

  /** `POST /pengaduan` (SISWA, ORANG_TUA): kirim pengaduan baru di schema jenjang aktif. */
  async buat(dto: CreatePengaduanDto, user: AuthUser, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const row = await this.tenant.transaksi(aktor, (tx) =>
      tx.pengaduan.create({
        data: {
          id_pelapor: user.sub,
          jenis_pengaduan: dto.jenis_pengaduan,
          tujuan_pengaduan: dto.tujuan_pengaduan,
          subjek: dto.subjek,
          isi_pengaduan: dto.isi_pengaduan,
          prioritas: dto.prioritas ?? 'NORMAL',
          status: 'BARU',
          is_anonim: dto.is_anonim ?? false,
        },
        include: { penanganan: { select: { nama_lengkap: true } } },
      }),
    );
    const peta = await this.petaNamaUser([user.sub]);
    return ok(
      kePengaduanItem(row, jenjang, {
        namaPelapor: peta.get(user.sub) ?? null,
        jumlahRespon: 0,
        sudahDieskalasi: false,
        untukPelaporSendiri: true,
      }),
      'Pengaduan berhasil dikirim',
    );
  }

  /** `GET /pengaduan/saya` (SISWA, ORANG_TUA): daftar pengaduan milik sendiri (termasuk yang anonim). */
  async saya(q: ListPengaduanQueryDto, user: AuthUser) {
    const jenjang = this.tenant.jenjang;
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.PengaduanWhereInput = {
      id_pelapor: user.sub,
      ...(q.status ? { status: q.status } : {}),
      ...(q.tujuan ? { tujuan_pengaduan: q.tujuan } : {}),
      ...(q.prioritas ? { prioritas: q.prioritas } : {}),
      ...(q.q
        ? { OR: [{ subjek: { contains: q.q, mode: 'insensitive' } }, { isi_pengaduan: { contains: q.q, mode: 'insensitive' } }] }
        : {}),
    };

    const db = this.tenant.db;
    const [rows, total, peta] = await Promise.all([
      db.pengaduan.findMany({
        where,
        include: {
          penanganan: { select: { nama_lengkap: true } },
          pengaduan_respon: { select: { tipe_respon: true } },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.pengaduan.count({ where }),
      this.petaNamaUser([user.sub]),
    ]);

    const namaPelapor = peta.get(user.sub) ?? null;
    const data = rows.map((r) =>
      kePengaduanItem(r, jenjang, {
        namaPelapor,
        // Pelapor hanya melihat balasan publik (bukan catatan internal atau alasan eskalasi).
        jumlahRespon: r.pengaduan_respon.filter((res) => res.tipe_respon === 'BALASAN').length,
        sudahDieskalasi: r.pengaduan_respon.some((res) => res.tipe_respon === 'ESKALASI'),
        untukPelaporSendiri: true,
      }),
    );
    return paged(data, page, limit, total);
  }

  /** `GET /pengaduan` (GURU_BK, ADMIN_JENJANG, KEPALA_SEKOLAH, SUPER_ADMIN): daftar pengaduan masuk di jenjang aktif. */
  async daftar(q: ListPengaduanQueryDto, user: AuthUser) {
    const jenjang = this.tenant.jenjang;
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const peran = peranPenangan(user, jenjang);

    const syaratPeran: Prisma.PengaduanWhereInput =
      peran === 'SUPER_ADMIN'
        ? {}
        : peran === 'UNIT_ADMIN'
          ? {
              // Admin/Kepsek melihat BK, ADMIN, serta pengaduan yang dieskalasi dari unit; tidak melihat laporan langsung ke Yayasan.
              OR: [
                { tujuan_pengaduan: { in: ['BK', 'ADMIN'] } },
                { tujuan_pengaduan: 'YAYASAN', pengaduan_respon: { some: { tipe_respon: 'ESKALASI' } } },
              ],
            }
          : {
              // Guru BK hanya melihat tujuan BK (serta yang pernah dieskalasi sendiri).
              OR: [
                { tujuan_pengaduan: 'BK' },
                { tujuan_pengaduan: 'YAYASAN', pengaduan_respon: { some: { tipe_respon: 'ESKALASI', id_responder: user.sub } } },
              ],
            };

    const filterTambahan: Prisma.PengaduanWhereInput[] = [];
    if (Object.keys(syaratPeran).length) filterTambahan.push(syaratPeran);
    if (q.status) filterTambahan.push({ status: q.status });
    if (q.tujuan) filterTambahan.push({ tujuan_pengaduan: q.tujuan });
    if (q.prioritas) filterTambahan.push({ prioritas: q.prioritas });
    if (q.q) {
      filterTambahan.push({
        OR: [{ subjek: { contains: q.q, mode: 'insensitive' } }, { isi_pengaduan: { contains: q.q, mode: 'insensitive' } }],
      });
    }
    const where: Prisma.PengaduanWhereInput = filterTambahan.length ? { AND: filterTambahan } : {};

    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.pengaduan.findMany({
        where,
        include: {
          penanganan: { select: { nama_lengkap: true } },
          pengaduan_respon: { select: { tipe_respon: true } },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.pengaduan.count({ where }),
    ]);

    // Hanya minta nama pelapor untuk baris NON-anonim.
    const peta = await this.petaNamaUser(rows.filter((r) => !r.is_anonim).map((r) => r.id_pelapor));
    const data = rows.map((r) =>
      kePengaduanItem(r, jenjang, {
        namaPelapor: r.is_anonim ? null : (peta.get(r.id_pelapor) ?? null),
        jumlahRespon: r.pengaduan_respon.length,
        sudahDieskalasi: r.pengaduan_respon.some((res) => res.tipe_respon === 'ESKALASI'),
        untukPelaporSendiri: false,
      }),
    );
    return paged(data, page, limit, total);
  }

  /**
   * `GET /pengaduan/yayasan` [Y] (SUPER_ADMIN): daftar pengaduan tujuan `YAYASAN` lintas seluruh 6 schema jenjang.
   * Setiap item selalu menyertakan `jenjang` (YAY-06 / GAP-23) untuk override `X-Jenjang` saat membuka detail/balasan.
   */
  async daftarYayasan(q: ListPengaduanYayasanQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const daftarJenjang: readonly Jenjang[] = q.jenjang ? [q.jenjang] : JENJANG_LIST;
    const where: Prisma.PengaduanWhereInput = {
      tujuan_pengaduan: 'YAYASAN',
      ...(q.status ? { status: q.status } : {}),
      ...(q.prioritas ? { prioritas: q.prioritas } : {}),
      ...(q.q
        ? { OR: [{ subjek: { contains: q.q, mode: 'insensitive' } }, { isi_pengaduan: { contains: q.q, mode: 'insensitive' } }] }
        : {}),
    };

    const ambilPerJenjang = page * limit;
    const hasilPerJenjang = await Promise.all(
      daftarJenjang.map(async (jenjang) => {
        const db = this.manager.jenjang(jenjang);
        const rows = await db.pengaduan.findMany({
          where,
          include: {
            penanganan: { select: { nama_lengkap: true } },
            pengaduan_respon: { select: { tipe_respon: true } },
          },
          orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
          take: ambilPerJenjang,
        });
        const count = await db.pengaduan.count({ where });
        return { jenjang, rows, count };
      }),
    );

    const total = hasilPerJenjang.reduce((sum, h) => sum + h.count, 0);
    const gabungan: Array<{ jenjang: Jenjang; row: BarisPengaduanRingkas }> = [];
    for (const h of hasilPerJenjang) {
      for (const row of h.rows) gabungan.push({ jenjang: h.jenjang, row });
    }
    gabungan.sort((a, b) => b.row.created_at.getTime() - a.row.created_at.getTime() || b.row.id.localeCompare(a.row.id));

    const halaman = gabungan.slice((page - 1) * limit, page * limit);
    const peta = await this.petaNamaUser(halaman.filter((x) => !x.row.is_anonim).map((x) => x.row.id_pelapor));
    const data = halaman.map(({ jenjang, row }) =>
      kePengaduanItem(row, jenjang, {
        namaPelapor: row.is_anonim ? null : (peta.get(row.id_pelapor) ?? null),
        jumlahRespon: row.pengaduan_respon.length,
        sudahDieskalasi: row.pengaduan_respon.some((res) => res.tipe_respon === 'ESKALASI'),
        untukPelaporSendiri: false,
      }),
    );
    return paged(data, page, limit, total);
  }

  /** Menyusun respons detail pengaduan dari baris DB + pemeriksaan hak akses sesuai peran. */
  private async susunDetail(row: BarisPengaduanDetail, jenjang: Jenjang, user: AuthUser, peran: PeranPenangan) {
    const sudahDieskalasi = row.pengaduan_respon.some((r) => r.tipe_respon === 'ESKALASI');
    const untukPelaporSendiri = peran === 'PELAPOR';

    if (untukPelaporSendiri) {
      if (row.id_pelapor !== user.sub) {
        throw new ForbiddenException('Anda tidak berhak melihat pengaduan ini');
      }
    } else if (peran === 'YAYASAN') {
      if (row.tujuan_pengaduan !== 'YAYASAN') {
        throw new ForbiddenException('Pengurus Yayasan hanya dapat mengakses pengaduan tujuan Yayasan');
      }
    } else if (peran === 'UNIT_ADMIN') {
      if (row.tujuan_pengaduan === 'YAYASAN' && !sudahDieskalasi) {
        throw new ForbiddenException('Pengaduan langsung ke Yayasan hanya dapat dilihat oleh Pengurus Yayasan atau Super Admin');
      }
    } else if (peran === 'BK') {
      const dieskalasiSendiri = row.pengaduan_respon.some((r) => r.tipe_respon === 'ESKALASI' && r.id_responder === user.sub);
      if (row.tujuan_pengaduan !== 'BK' && !(row.tujuan_pengaduan === 'YAYASAN' && dieskalasiSendiri)) {
        throw new ForbiddenException('Guru BK hanya dapat mengakses pengaduan tujuan BK');
      }
    }

    const responTerlihat = untukPelaporSendiri
      ? row.pengaduan_respon.filter((r) => r.tipe_respon === 'BALASAN')
      : row.pengaduan_respon;

    const idsUser = responTerlihat.map((r) => r.id_responder);
    if (!row.is_anonim || untukPelaporSendiri) idsUser.push(row.id_pelapor);
    const peta = await this.petaNamaUser(idsUser);

    const respon: PengaduanResponItem[] = responTerlihat.map((r) => ({
      id: r.id,
      id_pengaduan: r.id_pengaduan,
      id_responder: r.id_responder,
      nama_responder: peta.get(r.id_responder) ?? null,
      isi_respon: r.isi_respon,
      tipe_respon: r.tipe_respon as TipeResponPengaduan,
      created_at: r.created_at.toISOString(),
    }));

    const item = kePengaduanItem(row, jenjang, {
      namaPelapor: row.is_anonim && !untukPelaporSendiri ? null : (peta.get(row.id_pelapor) ?? null),
      jumlahRespon: respon.length,
      sudahDieskalasi,
      untukPelaporSendiri,
    });
    const hasil: PengaduanDetail = { ...item, respon };
    return ok(hasil);
  }

  /** `GET /pengaduan/:id` (SISWA, ORANG_TUA, GURU_BK, ADMIN_JENJANG, KEPALA_SEKOLAH, SUPER_ADMIN): detail + linimasa respon. */
  async detail(id: string, user: AuthUser) {
    const jenjang = this.tenant.jenjang;
    const row = (await this.tenant.db.pengaduan.findUnique({
      where: { id },
      include: {
        penanganan: { select: { nama_lengkap: true } },
        pengaduan_respon: { orderBy: [{ created_at: 'asc' }, { id: 'asc' }] },
      },
    })) as BarisPengaduanDetail | null;
    if (!row) throw new NotFoundException(PESAN_TIDAK_ADA);
    return this.susunDetail(row, jenjang, user, peranPenangan(user, jenjang));
  }

  /** `GET /pengaduan/yayasan/:jenjang/:id` [Y] (YAYASAN, SUPER_ADMIN): detail pengaduan tujuan Yayasan lintas jenjang. */
  async detailYayasan(jenjang: Jenjang, id: string, user: AuthUser) {
    const row = (await this.manager.jenjang(jenjang).pengaduan.findUnique({
      where: { id },
      include: {
        penanganan: { select: { nama_lengkap: true } },
        pengaduan_respon: { orderBy: [{ created_at: 'asc' }, { id: 'asc' }] },
      },
    })) as BarisPengaduanDetail | null;
    if (!row) throw new NotFoundException(PESAN_TIDAK_ADA);
    const peran: PeranPenangan = hasRole(user, ['SUPER_ADMIN']) ? 'SUPER_ADMIN' : 'YAYASAN';
    return this.susunDetail(row, jenjang, user, peran);
  }

  private async jalankanTambahRespon(
    tx: Prisma.TransactionClient,
    id: string,
    dto: CreateResponPengaduanDto,
    user: AuthUser,
    peran: PeranPenangan,
  ) {
    const tipeRespon = dto.tipe_respon ?? 'BALASAN';
    const row = await tx.pengaduan.findUnique({
      where: { id },
      select: { id: true, tujuan_pengaduan: true, status: true, id_penanganan: true },
    });
    if (!row) throw new NotFoundException(PESAN_TIDAK_ADA);
    this.cekBolehKelola(row, peran);

    const dibuat = await tx.pengaduanRespon.create({
      data: {
        id_pengaduan: id,
        id_responder: user.sub,
        isi_respon: dto.isi_respon,
        tipe_respon: tipeRespon,
      },
    });

    const ubahan: Prisma.PengaduanUncheckedUpdateInput = {};
    if (row.status === 'BARU' && tipeRespon === 'BALASAN') ubahan.status = 'DIPROSES';
    if (row.id_penanganan === null) {
      const guru = await tx.guru.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
      if (guru) ubahan.id_penanganan = guru.id;
    }
    if (Object.keys(ubahan).length) {
      await tx.pengaduan.update({ where: { id }, data: ubahan });
    }
    return dibuat;
  }

  /** `POST /pengaduan/:id/respon` (GURU_BK, ADMIN_JENJANG, SUPER_ADMIN): tambah balasan atau catatan internal. */
  async tambahRespon(id: string, dto: CreateResponPengaduanDto, user: AuthUser, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const peran = peranPenangan(user, jenjang);
    const responBaru = await this.tenant.transaksi(aktor, (tx) => this.jalankanTambahRespon(tx, id, dto, user, peran));
    const peta = await this.petaNamaUser([user.sub]);
    const data: PengaduanResponItem = {
      id: responBaru.id,
      id_pengaduan: responBaru.id_pengaduan,
      id_responder: responBaru.id_responder,
      nama_responder: peta.get(user.sub) ?? null,
      isi_respon: responBaru.isi_respon,
      tipe_respon: responBaru.tipe_respon as TipeResponPengaduan,
      created_at: responBaru.created_at.toISOString(),
    };
    return ok(data, 'Respon pengaduan berhasil dikirim');
  }

  /** `POST /pengaduan/yayasan/:jenjang/:id/respon` [Y] (YAYASAN, SUPER_ADMIN): balas pengaduan tujuan Yayasan. */
  async tambahResponYayasan(jenjang: Jenjang, id: string, dto: CreateResponPengaduanDto, user: AuthUser, aktor: Aktor) {
    const peran: PeranPenangan = hasRole(user, ['SUPER_ADMIN']) ? 'SUPER_ADMIN' : 'YAYASAN';
    const responBaru = await this.tenant.transaksiUntuk(jenjang, aktor, (tx) => this.jalankanTambahRespon(tx, id, dto, user, peran));
    const peta = await this.petaNamaUser([user.sub]);
    const data: PengaduanResponItem = {
      id: responBaru.id,
      id_pengaduan: responBaru.id_pengaduan,
      id_responder: responBaru.id_responder,
      nama_responder: peta.get(user.sub) ?? null,
      isi_respon: responBaru.isi_respon,
      tipe_respon: responBaru.tipe_respon as TipeResponPengaduan,
      created_at: responBaru.created_at.toISOString(),
    };
    return ok(data, 'Respon pengaduan berhasil dikirim');
  }

  private async jalankanUbahStatus(
    tx: Prisma.TransactionClient,
    id: string,
    dto: UpdateStatusPengaduanDto,
    peran: PeranPenangan,
  ) {
    const row = await tx.pengaduan.findUnique({ where: { id }, select: { id: true, tujuan_pengaduan: true } });
    if (!row) throw new NotFoundException(PESAN_TIDAK_ADA);
    this.cekBolehKelola(row, peran);

    if (typeof dto.id_penanganan === 'string') {
      const guru = await tx.guru.findFirst({ where: { id: dto.id_penanganan, deleted_at: null }, select: { id: true } });
      if (!guru) throw new UnprocessableEntityException('Guru penangan tidak ditemukan');
    }

    return tx.pengaduan.update({
      where: { id },
      data: {
        status: dto.status,
        ...(dto.prioritas !== undefined ? { prioritas: dto.prioritas } : {}),
        ...(dto.id_penanganan !== undefined ? { id_penanganan: dto.id_penanganan } : {}),
      },
      include: {
        penanganan: { select: { nama_lengkap: true } },
        pengaduan_respon: { select: { tipe_respon: true } },
      },
    });
  }

  /** `PATCH /pengaduan/:id/status` (GURU_BK, ADMIN_JENJANG, SUPER_ADMIN): perbarui status, prioritas, atau guru penangan. */
  async ubahStatus(id: string, dto: UpdateStatusPengaduanDto, user: AuthUser, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const peran = peranPenangan(user, jenjang);
    const diperbarui = await this.tenant.transaksi(aktor, (tx) => this.jalankanUbahStatus(tx, id, dto, peran));

    const peta = diperbarui.is_anonim ? new Map<string, string>() : await this.petaNamaUser([diperbarui.id_pelapor]);
    return ok(
      kePengaduanItem(diperbarui, jenjang, {
        namaPelapor: diperbarui.is_anonim ? null : (peta.get(diperbarui.id_pelapor) ?? null),
        jumlahRespon: diperbarui.pengaduan_respon.length,
        sudahDieskalasi: diperbarui.pengaduan_respon.some((r) => r.tipe_respon === 'ESKALASI'),
        untukPelaporSendiri: false,
      }),
      'Status pengaduan diperbarui',
    );
  }

  /** `PATCH /pengaduan/yayasan/:jenjang/:id/status` [Y] (YAYASAN, SUPER_ADMIN): perbarui status pengaduan tujuan Yayasan. */
  async ubahStatusYayasan(jenjang: Jenjang, id: string, dto: UpdateStatusPengaduanDto, user: AuthUser, aktor: Aktor) {
    const peran: PeranPenangan = hasRole(user, ['SUPER_ADMIN']) ? 'SUPER_ADMIN' : 'YAYASAN';
    const diperbarui = await this.tenant.transaksiUntuk(jenjang, aktor, (tx) => this.jalankanUbahStatus(tx, id, dto, peran));

    const peta = diperbarui.is_anonim ? new Map<string, string>() : await this.petaNamaUser([diperbarui.id_pelapor]);
    return ok(
      kePengaduanItem(diperbarui, jenjang, {
        namaPelapor: diperbarui.is_anonim ? null : (peta.get(diperbarui.id_pelapor) ?? null),
        jumlahRespon: diperbarui.pengaduan_respon.length,
        sudahDieskalasi: diperbarui.pengaduan_respon.some((r) => r.tipe_respon === 'ESKALASI'),
        untukPelaporSendiri: false,
      }),
      'Status pengaduan diperbarui',
    );
  }

  /** `POST /pengaduan/:id/eskalasi` (GURU_BK, ADMIN_JENJANG, SUPER_ADMIN): eskalasi tujuan ke `YAYASAN` + catat alasan. */
  async eskalasi(id: string, dto: EskalasiPengaduanDto, user: AuthUser, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const peran = peranPenangan(user, jenjang);

    const diperbarui = await this.tenant.transaksi(aktor, async (tx) => {
      const row = await tx.pengaduan.findUnique({ where: { id }, select: { id: true, tujuan_pengaduan: true, status: true } });
      if (!row) throw new NotFoundException(PESAN_TIDAK_ADA);
      if (row.tujuan_pengaduan === 'YAYASAN') {
        throw new ConflictException('Pengaduan sudah berada di tingkat Yayasan');
      }
      this.cekBolehKelola(row, peran);

      await tx.pengaduanRespon.create({
        data: {
          id_pengaduan: id,
          id_responder: user.sub,
          isi_respon: dto.alasan,
          tipe_respon: 'ESKALASI',
        },
      });

      return tx.pengaduan.update({
        where: { id },
        data: {
          tujuan_pengaduan: 'YAYASAN',
          ...(row.status === 'BARU' ? { status: 'DIPROSES' } : {}),
        },
        include: {
          penanganan: { select: { nama_lengkap: true } },
          pengaduan_respon: { select: { tipe_respon: true } },
        },
      });
    });

    const peta = diperbarui.is_anonim ? new Map<string, string>() : await this.petaNamaUser([diperbarui.id_pelapor]);
    return ok(
      kePengaduanItem(diperbarui, jenjang, {
        namaPelapor: diperbarui.is_anonim ? null : (peta.get(diperbarui.id_pelapor) ?? null),
        jumlahRespon: diperbarui.pengaduan_respon.length,
        sudahDieskalasi: true,
        untukPelaporSendiri: false,
      }),
      'Pengaduan berhasil dieskalasi ke Yayasan',
    );
  }
}
