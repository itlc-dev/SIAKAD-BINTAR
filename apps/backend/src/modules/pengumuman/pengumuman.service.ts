import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type {
  Jenjang,
  KategoriPengumuman,
  PengumumanItem,
  Role,
  StatusPengumuman,
  TargetPeranPengumuman,
} from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import { hasRole, type AuthUser } from '../../common/guards/access';
import type { Prisma } from '../../generated/yayasan';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { CreatePengumumanDto, ListPengumumanQueryDto, UpdatePengumumanDto } from './pengumuman.dto';

const INCLUDE_PEMBUAT = { pembuat: { select: { nama_lengkap: true } } } as const;
type BarisPengumuman = Prisma.PengumumanGetPayload<{ include: typeof INCLUDE_PEMBUAT }>;

const ROLE_PENGELOLA_UNIT: readonly Role[] = ['ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU'];
const ROLE_GURU: readonly Role[] = ['GURU', 'WALI_KELAS', 'GURU_BK', 'KASIR', 'BENDAHARA'];

function kePengumuman(p: BarisPengumuman, namaRombel: string | null = null): PengumumanItem {
  return {
    id: p.id,
    judul: p.judul,
    isi: p.isi,
    kategori: p.kategori as KategoriPengumuman,
    target_peran: p.target_peran as TargetPeranPengumuman,
    kode_jenjang: (p.kode_jenjang as Jenjang | null) ?? null,
    id_rombel: p.id_rombel,
    nama_rombel: namaRombel,
    disematkan: p.disematkan,
    status: p.status as StatusPengumuman,
    dipublikasikan_pada: p.dipublikasikan_pada ? p.dipublikasikan_pada.toISOString() : null,
    kedaluwarsa_pada: p.kedaluwarsa_pada ? p.kedaluwarsa_pada.toISOString() : null,
    dibuat_oleh: p.dibuat_oleh,
    nama_pembuat: p.pembuat?.nama_lengkap ?? null,
    created_at: p.created_at.toISOString(),
    updated_at: p.updated_at.toISOString(),
  };
}

function uraiWaktuOpsional(nilai: string | null | undefined, field: string): Date | null | undefined {
  if (nilai === undefined) return undefined;
  if (nilai === null) return null;
  const d = new Date(nilai);
  if (Number.isNaN(d.getTime())) {
    throw new UnprocessableEntityException([{ field, message: `Format waktu ${field} tidak valid` }]);
  }
  return d;
}

/**
 * Layanan Modul Papan Pengumuman Sederhana (F5-21 / R13 / N10).
 * Pengganti notifikasi push/WA (KEP-13, SCOPE.md): pengumuman yayasan, unit jenjang, maupun rombel tertentu,
 * dengan penyaringan peran (`SEMUA`, `GURU`, `SISWA`, `ORANG_TUA`), penyematan (`disematkan`), dan masa berlaku.
 */
@Injectable()
export class PengumumanService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly manager: PrismaManager,
  ) {}

  private adalahSuperAdmin(user: AuthUser): boolean {
    return hasRole(user, ['SUPER_ADMIN']);
  }

  private adalahYayasan(user: AuthUser): boolean {
    return hasRole(user, ['YAYASAN']);
  }

  private adalahPengelola(user: AuthUser): boolean {
    return this.adalahSuperAdmin(user) || this.adalahYayasan(user) || user.roles.some((r) => ROLE_PENGELOLA_UNIT.includes(r.role));
  }

  private jenjangDikelola(user: AuthUser): Jenjang[] {
    const daftar = new Set<Jenjang>();
    for (const r of user.roles) {
      if (!ROLE_PENGELOLA_UNIT.includes(r.role)) continue;
      if (r.jenjang === null) user.jenjang.forEach((j) => daftar.add(j));
      else daftar.add(r.jenjang);
    }
    return [...daftar];
  }

  private pastikanBolehTulisJenjang(user: AuthUser, kodeJenjang: Jenjang | null): void {
    if (this.adalahSuperAdmin(user)) return;
    if (!kodeJenjang) {
      if (this.adalahYayasan(user)) return;
      throw new ForbiddenException('Hanya Pengurus Yayasan atau Super Admin yang dapat mengelola pengumuman tingkat yayasan');
    }
    const bolehUnit = user.roles.some((r) => ROLE_PENGELOLA_UNIT.includes(r.role) && (r.jenjang === null || r.jenjang === kodeJenjang));
    if (!bolehUnit) {
      throw new ForbiddenException(`Anda tidak memiliki wewenang mengelola pengumuman untuk jenjang ${kodeJenjang}`);
    }
  }

  /** Target peran yang relevan untuk pembaca biasa (di luar pengelola). */
  private targetPeranTerlihat(user: AuthUser): TargetPeranPengumuman[] | null {
    if (this.adalahPengelola(user)) return null; // pengelola melihat semua target peran
    const hasil = new Set<TargetPeranPengumuman>(['SEMUA']);
    if (user.roles.some((r) => ROLE_GURU.includes(r.role))) hasil.add('GURU');
    if (user.roles.some((r) => r.role === 'SISWA' || r.role === 'SEKRETARIS_KELAS')) hasil.add('SISWA');
    if (user.roles.some((r) => r.role === 'ORANG_TUA')) hasil.add('ORANG_TUA');
    return [...hasil];
  }

  /** Apakah pembaca murni siswa (sehingga pengumuman bertarget `id_rombel` harus cocok dengan rombel aktifnya). */
  private hanyaSiswa(user: AuthUser): boolean {
    if (this.adalahPengelola(user)) return false;
    if (user.roles.some((r) => ROLE_GURU.includes(r.role))) return false;
    return user.roles.some((r) => r.role === 'SISWA' || r.role === 'SEKRETARIS_KELAS');
  }

  private async rombelAktifSiswa(user: AuthUser): Promise<string[]> {
    if (!user.jenjang.length) return [];
    const hasil = await Promise.all(
      user.jenjang.map(async (j) => {
        const db = this.manager.jenjang(j);
        const siswa = await db.siswa.findFirst({ where: { id_user: user.sub, deleted_at: null }, select: { id: true } });
        if (!siswa) return [] as string[];
        const penempatan = await db.penempatanSiswa.findMany({
          where: { id_siswa: siswa.id, status: 'AKTIF' },
          select: { id_rombel: true },
        });
        return penempatan.map((p) => p.id_rombel);
      }),
    );
    return [...new Set(hasil.flat())];
  }

  private async pastikanRombelAda(kodeJenjang: Jenjang | null, idRombel: string | null): Promise<void> {
    if (!idRombel) return;
    if (!kodeJenjang) {
      throw new UnprocessableEntityException([{ field: 'id_rombel', message: 'id_rombel wajib disertai kode_jenjang' }]);
    }
    const rombel = await this.manager.jenjang(kodeJenjang).rombel.findUnique({ where: { id: idRombel }, select: { id: true } });
    if (!rombel) {
      throw new UnprocessableEntityException([{ field: 'id_rombel', message: `Rombel tidak ditemukan pada jenjang ${kodeJenjang}` }]);
    }
  }

  /** Melengkapi `nama_rombel` secara batch per jenjang untuk baris yang memiliki `id_rombel`. */
  private async perkayaNamaRombel(rows: BarisPengumuman[]): Promise<PengumumanItem[]> {
    const perJenjang = new Map<Jenjang, Set<string>>();
    for (const r of rows) {
      if (r.kode_jenjang && r.id_rombel) {
        const j = r.kode_jenjang as Jenjang;
        const set = perJenjang.get(j) ?? new Set<string>();
        set.add(r.id_rombel);
        perJenjang.set(j, set);
      }
    }
    const petaRombel = new Map<string, string>();
    await Promise.all(
      [...perJenjang.entries()].map(async ([jenjang, ids]) => {
        const list = await this.manager.jenjang(jenjang).rombel.findMany({
          where: { id: { in: [...ids] } },
          select: { id: true, nama_rombel: true },
        });
        for (const rm of list) petaRombel.set(`${jenjang}:${rm.id}`, rm.nama_rombel);
      }),
    );
    return rows.map((r) => kePengumuman(r, r.kode_jenjang && r.id_rombel ? (petaRombel.get(`${r.kode_jenjang}:${r.id_rombel}`) ?? null) : null));
  }

  /** `GET /pengumuman`: papan pengumuman untuk seluruh user login (serta mode `kelola=true` bagi pengelola). */
  async list(q: ListPengumumanQueryDto, user: AuthUser) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const sa = this.adalahSuperAdmin(user);
    const yayasan = this.adalahYayasan(user);
    const bolehBacaSemua = sa || yayasan;
    const pengelola = this.adalahPengelola(user);
    const modeKelola = Boolean(q.kelola && pengelola);
    const dan: Prisma.PengumumanWhereInput[] = [];

    if (q.kategori) dan.push({ kategori: q.kategori });
    if (q.target_peran) dan.push({ target_peran: q.target_peran });
    if (q.id_rombel) dan.push({ id_rombel: q.id_rombel });
    if (q.q) {
      dan.push({
        OR: [{ judul: { contains: q.q, mode: 'insensitive' } }, { isi: { contains: q.q, mode: 'insensitive' } }],
      });
    }

    if (modeKelola) {
      if (q.status) dan.push({ status: q.status });
      if (!sa) {
        const unit = this.jenjangDikelola(user);
        if (yayasan) {
          dan.push(unit.length ? { OR: [{ kode_jenjang: null }, { kode_jenjang: { in: unit } }] } : { kode_jenjang: null });
        } else {
          dan.push({ kode_jenjang: { in: unit } });
        }
      }
    } else {
      // Mode papan baca: hanya TERBIT & belum kedaluwarsa (kecuali pengelola memfilter status secara eksplisit).
      const statusEfektif = pengelola && q.status ? q.status : 'TERBIT';
      dan.push({ status: statusEfektif });
      if (statusEfektif === 'TERBIT') {
        dan.push({ OR: [{ kedaluwarsa_pada: null }, { kedaluwarsa_pada: { gte: new Date() } }] });
      }
    }

    // Filter cakupan jenjang
    if (q.jenjang === 'YAYASAN') {
      dan.push({ kode_jenjang: null });
    } else if (q.jenjang) {
      if (!bolehBacaSemua && !user.jenjang.includes(q.jenjang)) {
        throw new ForbiddenException('Anda tidak memiliki akses ke jenjang ini');
      }
      dan.push(q.khusus_jenjang || modeKelola ? { kode_jenjang: q.jenjang } : { OR: [{ kode_jenjang: null }, { kode_jenjang: q.jenjang }] });
    } else if (!bolehBacaSemua && !modeKelola) {
      dan.push(user.jenjang.length ? { OR: [{ kode_jenjang: null }, { kode_jenjang: { in: user.jenjang } }] } : { kode_jenjang: null });
    }

    // Filter target peran & rombel bagi non-pengelola
    const targetBoleh = this.targetPeranTerlihat(user);
    if (targetBoleh) dan.push({ target_peran: { in: targetBoleh } });

    if (this.hanyaSiswa(user)) {
      const rombelIds = await this.rombelAktifSiswa(user);
      dan.push(rombelIds.length ? { OR: [{ id_rombel: null }, { id_rombel: { in: rombelIds } }] } : { id_rombel: null });
    }

    const where: Prisma.PengumumanWhereInput = dan.length ? { AND: dan } : {};
    const db = this.tenant.yayasan;
    const [rows, total] = await Promise.all([
      db.pengumuman.findMany({
        where,
        include: INCLUDE_PEMBUAT,
        orderBy: [{ disematkan: 'desc' }, { dipublikasikan_pada: 'desc' }, { created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.pengumuman.count({ where }),
    ]);
    return paged(await this.perkayaNamaRombel(rows), page, limit, total);
  }

  /** `GET /pengumuman/:id`: detail satu pengumuman dengan pemeriksaan cakupan jenjang, peran, rombel, dan status. */
  async detail(id: string, user: AuthUser) {
    const row = await this.tenant.yayasan.pengumuman.findUnique({ where: { id }, include: INCLUDE_PEMBUAT });
    if (!row) throw new NotFoundException('Pengumuman tidak ditemukan');

    const bolehBacaSemua = this.adalahSuperAdmin(user) || this.adalahYayasan(user);
    const pengelola = this.adalahPengelola(user);
    if (!bolehBacaSemua && row.kode_jenjang !== null && !user.jenjang.includes(row.kode_jenjang as Jenjang)) {
      throw new ForbiddenException('Anda tidak memiliki akses ke pengumuman jenjang ini');
    }
    if (!pengelola) {
      if (row.status !== 'TERBIT') throw new ForbiddenException('Pengumuman belum dipublikasikan');
      if (row.kedaluwarsa_pada && row.kedaluwarsa_pada < new Date()) {
        throw new ForbiddenException('Pengumuman sudah kedaluwarsa');
      }
      const targetBoleh = this.targetPeranTerlihat(user);
      if (targetBoleh && !targetBoleh.includes(row.target_peran as TargetPeranPengumuman)) {
        throw new ForbiddenException('Pengumuman ini tidak ditujukan untuk peran Anda');
      }
      if (row.id_rombel && this.hanyaSiswa(user)) {
        const rombelIds = await this.rombelAktifSiswa(user);
        if (!rombelIds.includes(row.id_rombel)) {
          throw new ForbiddenException('Pengumuman ini khusus untuk rombel lain');
        }
      }
    }

    const [item] = await this.perkayaNamaRombel([row]);
    return ok(item!);
  }

  /** `POST /pengumuman`: buat pengumuman yayasan (SUPER_ADMIN) atau unit/rombel (pengelola unit). */
  async buat(dto: CreatePengumumanDto, user: AuthUser, aktor: Aktor) {
    const targetJenjang = dto.kode_jenjang ?? null;
    const targetRombel = dto.id_rombel ?? null;
    this.pastikanBolehTulisJenjang(user, targetJenjang);
    await this.pastikanRombelAda(targetJenjang, targetRombel);

    const status: StatusPengumuman = dto.status ?? 'TERBIT';
    const dipublikasikanPada = status === 'TERBIT' ? new Date() : null;
    const kedaluwarsaPada = uraiWaktuOpsional(dto.kedaluwarsa_pada, 'kedaluwarsa_pada') ?? null;
    if (dipublikasikanPada && kedaluwarsaPada && kedaluwarsaPada < dipublikasikanPada) {
      throw new UnprocessableEntityException([{ field: 'kedaluwarsa_pada', message: 'kedaluwarsa_pada tidak boleh di masa lalu' }]);
    }

    const row = await this.tenant.transaksiYayasan(aktor, (tx) =>
      tx.pengumuman.create({
        data: {
          judul: dto.judul,
          isi: dto.isi,
          kategori: dto.kategori ?? 'UMUM',
          target_peran: dto.target_peran ?? 'SEMUA',
          kode_jenjang: targetJenjang,
          id_rombel: targetRombel,
          disematkan: dto.disematkan ?? false,
          status,
          dipublikasikan_pada: dipublikasikanPada,
          kedaluwarsa_pada: kedaluwarsaPada,
          dibuat_oleh: user.sub,
        },
        include: INCLUDE_PEMBUAT,
      }),
    );
    const [item] = await this.perkayaNamaRombel([row]);
    return ok(item!, 'Pengumuman dibuat');
  }

  /** `PATCH /pengumuman/:id`: perbarui pengumuman sesuai wewenang jenjang. */
  async ubah(id: string, dto: UpdatePengumumanDto, user: AuthUser, aktor: Aktor) {
    if (!Object.values(dto).some((v) => v !== undefined)) {
      throw new BadRequestException('Minimal satu field harus dikirim untuk diperbarui');
    }
    const kedaluwarsaBaru = uraiWaktuOpsional(dto.kedaluwarsa_pada, 'kedaluwarsa_pada');

    const row = await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const lama = await tx.pengumuman.findUnique({ where: { id } });
      if (!lama) throw new NotFoundException('Pengumuman tidak ditemukan');
      this.pastikanBolehTulisJenjang(user, (lama.kode_jenjang as Jenjang | null) ?? null);

      const targetJenjang = dto.kode_jenjang === undefined ? ((lama.kode_jenjang as Jenjang | null) ?? null) : dto.kode_jenjang;
      this.pastikanBolehTulisJenjang(user, targetJenjang);

      const targetRombel = dto.id_rombel === undefined ? (targetJenjang === null ? null : lama.id_rombel) : dto.id_rombel;
      await this.pastikanRombelAda(targetJenjang, targetRombel);

      const statusBaru = (dto.status ?? lama.status) as StatusPengumuman;
      const dipublikasikanPada =
        statusBaru === 'TERBIT' && !lama.dipublikasikan_pada ? new Date() : lama.dipublikasikan_pada;
      const kedaluwarsaEfektif = kedaluwarsaBaru === undefined ? lama.kedaluwarsa_pada : kedaluwarsaBaru;
      if (dipublikasikanPada && kedaluwarsaEfektif && kedaluwarsaEfektif < dipublikasikanPada) {
        throw new UnprocessableEntityException([
          { field: 'kedaluwarsa_pada', message: 'kedaluwarsa_pada tidak boleh sebelum waktu publikasi' },
        ]);
      }

      return tx.pengumuman.update({
        where: { id },
        data: {
          ...(dto.judul !== undefined ? { judul: dto.judul } : {}),
          ...(dto.isi !== undefined ? { isi: dto.isi } : {}),
          ...(dto.kategori !== undefined ? { kategori: dto.kategori } : {}),
          ...(dto.target_peran !== undefined ? { target_peran: dto.target_peran } : {}),
          ...(dto.kode_jenjang !== undefined ? { kode_jenjang: targetJenjang } : {}),
          ...(dto.id_rombel !== undefined || targetJenjang === null ? { id_rombel: targetRombel } : {}),
          ...(dto.disematkan !== undefined ? { disematkan: dto.disematkan } : {}),
          ...(dto.status !== undefined ? { status: statusBaru, dipublikasikan_pada: dipublikasikanPada } : {}),
          ...(kedaluwarsaBaru !== undefined ? { kedaluwarsa_pada: kedaluwarsaBaru } : {}),
        },
        include: INCLUDE_PEMBUAT,
      });
    });

    const [item] = await this.perkayaNamaRombel([row]);
    return ok(item!, 'Pengumuman diperbarui');
  }

  /** `DELETE /pengumuman/:id`: hapus pengumuman sesuai wewenang jenjang. */
  async hapus(id: string, user: AuthUser, aktor: Aktor) {
    await this.tenant.transaksiYayasan(aktor, async (tx) => {
      const lama = await tx.pengumuman.findUnique({ where: { id }, select: { id: true, kode_jenjang: true } });
      if (!lama) throw new NotFoundException('Pengumuman tidak ditemukan');
      this.pastikanBolehTulisJenjang(user, (lama.kode_jenjang as Jenjang | null) ?? null);
      await tx.pengumuman.delete({ where: { id } });
    });
    return ok({ id }, 'Pengumuman dihapus');
  }
}
