import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AgendaKalender, JenisAgenda, Jenjang } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { type AuthUser, hasRole } from '../../common/guards/access';
import type { Prisma } from '../../generated/yayasan';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { keTanggal, parseTanggal } from '../siswa/tanggal';
import type { CreateAgendaKalenderDto, ListKalenderQueryDto, UpdateAgendaKalenderDto } from './kalender.dto';

const INCLUDE_PEMBUAT = { pembuat: { select: { nama_lengkap: true } } } as const;
type BarisAgenda = Prisma.AgendaKalenderGetPayload<{ include: typeof INCLUDE_PEMBUAT }>;

const keAgenda = (a: BarisAgenda): AgendaKalender => ({
  id: a.id,
  judul: a.judul,
  deskripsi: a.deskripsi,
  jenis: a.jenis as JenisAgenda,
  tgl_mulai: keTanggal(a.tgl_mulai),
  tgl_selesai: keTanggal(a.tgl_selesai),
  kode_jenjang: (a.kode_jenjang as Jenjang | null) ?? null,
  tahun_ajaran: a.tahun_ajaran,
  warna: a.warna,
  dibuat_oleh: a.dibuat_oleh,
  nama_pembuat: a.pembuat?.nama_lengkap ?? null,
  created_at: a.created_at.toISOString(),
  updated_at: a.updated_at.toISOString(),
});

function wajibTanggalKalender(nilai: string, field: string): Date {
  const d = parseTanggal(nilai);
  if (!d) throw new UnprocessableEntityException([{ field, message: `${field} tidak ada di kalender` }]);
  return d;
}

function rentangBulan(bulan: string): { awal: Date; akhir: Date } {
  const [yStr, mStr] = bulan.split('-');
  const tahun = Number(yStr);
  const bln = Number(mStr);
  return {
    awal: new Date(Date.UTC(tahun, bln - 1, 1)),
    akhir: new Date(Date.UTC(tahun, bln, 0)),
  };
}

/** Modul Kalender Akademik (F3-12 / R10): baca untuk semua user terautentikasi sesuai cakupan jenjang, CRUD oleh admin. */
@Injectable()
export class KalenderService {
  constructor(private readonly tenant: TenantPrisma) {}

  private adalahSuperAdmin(user: AuthUser): boolean {
    return hasRole(user, ['SUPER_ADMIN']);
  }

  private adalahYayasan(user: AuthUser): boolean {
    return hasRole(user, ['YAYASAN']);
  }

  private pastikanBolehTulisJenjang(user: AuthUser, kodeJenjang: Jenjang | null): void {
    if (this.adalahSuperAdmin(user)) return;
    if (!kodeJenjang) {
      if (this.adalahYayasan(user)) return;
      throw new ForbiddenException('Hanya Pengurus Yayasan atau Super Admin yang dapat mengelola agenda tingkat yayasan');
    }
    const bolehUnit = user.roles.some(
      (r) => (r.role === 'ADMIN_JENJANG' || r.role === 'WAKIL_KEPALA_SEKOLAH') && (r.jenjang === null || r.jenjang === kodeJenjang),
    );
    if (!bolehUnit) {
      throw new ForbiddenException(`Anda tidak memiliki wewenang mengelola agenda untuk jenjang ${kodeJenjang}`);
    }
  }

  async list(q: ListKalenderQueryDto, user: AuthUser) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 50;
    const dan: Prisma.AgendaKalenderWhereInput[] = [];

    if (q.jenis) dan.push({ jenis: q.jenis });
    if (q.tahun_ajaran) dan.push({ tahun_ajaran: q.tahun_ajaran });
    if (q.q) {
      dan.push({
        OR: [
          { judul: { contains: q.q, mode: 'insensitive' } },
          { deskripsi: { contains: q.q, mode: 'insensitive' } },
        ],
      });
    }

    if (q.bulan) {
      const { awal, akhir } = rentangBulan(q.bulan);
      dan.push({ tgl_mulai: { lte: akhir }, tgl_selesai: { gte: awal } });
    } else {
      const dari = q.dari ? wajibTanggalKalender(q.dari, 'dari') : undefined;
      const sampai = q.sampai ? wajibTanggalKalender(q.sampai, 'sampai') : undefined;
      if (dari && sampai && sampai < dari) {
        throw new UnprocessableEntityException([{ field: 'sampai', message: 'Tanggal sampai tidak boleh sebelum tanggal dari' }]);
      }
      if (dari) dan.push({ tgl_selesai: { gte: dari } });
      if (sampai) dan.push({ tgl_mulai: { lte: sampai } });
    }

    const bolehBacaSemua = this.adalahSuperAdmin(user) || this.adalahYayasan(user);
    if (q.jenjang === 'YAYASAN') {
      dan.push({ kode_jenjang: null });
    } else if (q.jenjang) {
      if (!bolehBacaSemua && !user.jenjang.includes(q.jenjang)) {
        throw new ForbiddenException('Anda tidak memiliki akses ke jenjang ini');
      }
      dan.push(q.khusus_jenjang ? { kode_jenjang: q.jenjang } : { OR: [{ kode_jenjang: null }, { kode_jenjang: q.jenjang }] });
    } else if (!bolehBacaSemua) {
      dan.push(user.jenjang.length ? { OR: [{ kode_jenjang: null }, { kode_jenjang: { in: user.jenjang } }] } : { kode_jenjang: null });
    }

    const where: Prisma.AgendaKalenderWhereInput = dan.length ? { AND: dan } : {};
    const db = this.tenant.yayasan;
    const [rows, total] = await Promise.all([
      db.agendaKalender.findMany({
        where,
        include: INCLUDE_PEMBUAT,
        orderBy: [{ tgl_mulai: 'asc' }, { tgl_selesai: 'asc' }, { created_at: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.agendaKalender.count({ where }),
    ]);
    return paged(rows.map(keAgenda), page, limit, total);
  }

  async detail(id: string, user: AuthUser) {
    const row = await this.tenant.yayasan.agendaKalender.findUnique({ where: { id }, include: INCLUDE_PEMBUAT });
    if (!row) throw new NotFoundException('Agenda kalender tidak ditemukan');
    if (!this.adalahSuperAdmin(user) && !this.adalahYayasan(user) && row.kode_jenjang !== null && !user.jenjang.includes(row.kode_jenjang as Jenjang)) {
      throw new ForbiddenException('Anda tidak memiliki akses ke agenda jenjang ini');
    }
    return ok(keAgenda(row));
  }

  async buat(dto: CreateAgendaKalenderDto, user: AuthUser, aktor: Aktor) {
    const tglMulai = wajibTanggalKalender(dto.tgl_mulai, 'tgl_mulai');
    const tglSelesai = wajibTanggalKalender(dto.tgl_selesai, 'tgl_selesai');
    if (tglSelesai < tglMulai) {
      throw new UnprocessableEntityException([{ field: 'tgl_selesai', message: 'tgl_selesai tidak boleh sebelum tgl_mulai' }]);
    }
    const targetJenjang = dto.kode_jenjang ?? null;
    this.pastikanBolehTulisJenjang(user, targetJenjang);

    const row = await this.tenant.transaksiYayasan(aktor, (tx) =>
      tx.agendaKalender.create({
        data: {
          judul: dto.judul,
          deskripsi: dto.deskripsi ?? null,
          jenis: dto.jenis ?? 'AKADEMIK',
          tgl_mulai: tglMulai,
          tgl_selesai: tglSelesai,
          kode_jenjang: targetJenjang,
          tahun_ajaran: dto.tahun_ajaran ?? null,
          warna: dto.warna ?? null,
          dibuat_oleh: user.sub,
        },
        include: INCLUDE_PEMBUAT,
      }),
    );
    return ok(keAgenda(row), 'Agenda kalender dibuat');
  }

  async ubah(id: string, dto: UpdateAgendaKalenderDto, user: AuthUser, aktor: Aktor) {
    if (!Object.values(dto).some((v) => v !== undefined)) {
      throw new BadRequestException('Minimal satu field harus dikirim untuk diperbarui');
    }
    const row = await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const lama = await tx.agendaKalender.findUnique({ where: { id } });
      if (!lama) throw new NotFoundException('Agenda kalender tidak ditemukan');
      this.pastikanBolehTulisJenjang(user, (lama.kode_jenjang as Jenjang | null) ?? null);

      const targetJenjang = dto.kode_jenjang === undefined ? ((lama.kode_jenjang as Jenjang | null) ?? null) : dto.kode_jenjang;
      this.pastikanBolehTulisJenjang(user, targetJenjang);

      const tglMulai = dto.tgl_mulai ? wajibTanggalKalender(dto.tgl_mulai, 'tgl_mulai') : lama.tgl_mulai;
      const tglSelesai = dto.tgl_selesai ? wajibTanggalKalender(dto.tgl_selesai, 'tgl_selesai') : lama.tgl_selesai;
      if (tglSelesai < tglMulai) {
        throw new UnprocessableEntityException([{ field: 'tgl_selesai', message: 'tgl_selesai tidak boleh sebelum tgl_mulai' }]);
      }

      return tx.agendaKalender.update({
        where: { id },
        data: {
          ...(dto.judul !== undefined ? { judul: dto.judul } : {}),
          ...(dto.deskripsi !== undefined ? { deskripsi: dto.deskripsi } : {}),
          ...(dto.jenis !== undefined ? { jenis: dto.jenis } : {}),
          ...(dto.tgl_mulai !== undefined ? { tgl_mulai: tglMulai } : {}),
          ...(dto.tgl_selesai !== undefined ? { tgl_selesai: tglSelesai } : {}),
          ...(dto.kode_jenjang !== undefined ? { kode_jenjang: dto.kode_jenjang } : {}),
          ...(dto.tahun_ajaran !== undefined ? { tahun_ajaran: dto.tahun_ajaran } : {}),
          ...(dto.warna !== undefined ? { warna: dto.warna } : {}),
        },
        include: INCLUDE_PEMBUAT,
      });
    });
    return ok(keAgenda(row), 'Agenda kalender diperbarui');
  }

  async hapus(id: string, user: AuthUser, aktor: Aktor) {
    await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const lama = await tx.agendaKalender.findUnique({ where: { id }, select: { id: true, kode_jenjang: true } });
      if (!lama) throw new NotFoundException('Agenda kalender tidak ditemukan');
      this.pastikanBolehTulisJenjang(user, (lama.kode_jenjang as Jenjang | null) ?? null);
      await tx.agendaKalender.delete({ where: { id } });
    });
    return ok({ id }, 'Agenda kalender dihapus');
  }
}
