import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ROLE_STAF_LIST, type Jenjang, type Role, type RoleStaf, type Staf } from '@siakad/shared-types';
import { ok, paged } from '../../common/api-result';
import type { Prisma } from '../../generated/jenjang';
import { type Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { AkunPegawaiService, PESAN_AKUN_BENTROK, bentrokUnik } from './akun-pegawai.service';
import type { ListStafQueryDto } from './guru.dto';
import { saringanPegawai } from './guru.service';
import type { CreateStafDto, UpdateStafDto } from './staf.dto';

type Baris = Prisma.StafGetPayload<object>;
interface Akun { username: string | null; email: string | null; role: RoleStaf | null }

const AKUN_KOSONG: Akun = { username: null, email: null, role: null };

const adalahSuperAdmin = (aktor: Aktor): boolean => aktor.roles.includes('SUPER_ADMIN');

/**
 * Kewenangan pemberian dan pengelolaan role staf (BUG-074 / K-05, keputusan mitra 2026-11-23):
 * - SUPER_ADMIN: semua role staf (STAF_TU, KASIR, BENDAHARA).
 * - BENDAHARA: hanya KASIR (tidak boleh memberi atau mengelola BENDAHARA maupun STAF_TU).
 * - ADMIN_JENJANG dan STAF_TU: hanya STAF_TU (tidak boleh memberi atau mengelola KASIR maupun BENDAHARA).
 */
export function bolehMemberiRole(aktor: Aktor, role: RoleStaf): boolean {
  if (adalahSuperAdmin(aktor)) return true;
  if (role === 'STAF_TU') return aktor.roles.some((r) => r === 'ADMIN_JENJANG' || r === 'STAF_TU');
  if (role === 'KASIR') return aktor.roles.includes('BENDAHARA');
  return false;
}

const PESAN_ROLE_DITOLAK: Record<RoleStaf, { beri: string; kelola: string }> = {
  KASIR: {
    beri: 'Hanya bendahara atau super admin yang boleh memberi role KASIR',
    kelola: 'Hanya bendahara atau super admin yang boleh mengubah atau menghapus staf berperan KASIR',
  },
  BENDAHARA: {
    beri: 'Hanya super admin yang boleh memberi role BENDAHARA',
    kelola: 'Hanya super admin yang boleh mengubah atau menghapus staf berperan BENDAHARA',
  },
  STAF_TU: {
    beri: 'Hanya admin jenjang, staf TU, atau super admin yang boleh memberi role STAF_TU',
    kelola: 'Hanya admin jenjang, staf TU, atau super admin yang boleh mengubah atau menghapus staf berperan STAF_TU',
  },
};

export function pastikanBolehMemberiRole(aktor: Aktor, role: RoleStaf): void {
  if (!bolehMemberiRole(aktor, role)) {
    throw new ForbiddenException(PESAN_ROLE_DITOLAK[role].beri);
  }
}

/** Staf yang sudah berperan hanya boleh diubah atau dihapus oleh aktor yang berwenang atas role tersebut. */
export function pastikanBolehMengelola(aktor: Aktor, roleSekarang: RoleStaf | null): void {
  if (roleSekarang && !bolehMemberiRole(aktor, roleSekarang)) {
    throw new ForbiddenException(PESAN_ROLE_DITOLAK[roleSekarang].kelola);
  }
}

const keStaf = (s: Baris, a: Akun): Staf => ({
  id: s.id,
  id_user: s.id_user,
  username: a.username,
  email: a.email,
  nip: s.nip,
  nama_lengkap: s.nama_lengkap,
  jabatan: s.jabatan,
  bagian: s.bagian,
  status_kepegawaian: s.status_kepegawaian,
  no_hp: s.no_hp,
  role: a.role,
  is_active: s.is_active,
  created_at: s.created_at.toISOString(),
  updated_at: s.updated_at.toISOString(),
});

@Injectable()
export class StafService {
  constructor(private readonly tenant: TenantPrisma, private readonly akun: AkunPegawaiService) {}

  /** Username, email, dan role staf di jenjang ini dari schema_yayasan, dibaca terpisah lewat id. */
  private async akunDari(ids: string[]): Promise<Map<string, Akun>> {
    const hasil = new Map<string, Akun>();
    if (!ids.length) return hasil;
    const jenjang = this.tenant.jenjang;
    const [users, roles] = await Promise.all([
      this.tenant.yayasan.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true, email: true } }),
      this.tenant.yayasan.userRole.findMany({
        where: { id_user: { in: ids }, role: { nama_role: { in: [...ROLE_STAF_LIST] } }, unit_jenjang: { kode_jenjang: jenjang } },
        select: { id_user: true, role: { select: { nama_role: true } } },
      }),
    ]);
    for (const u of users) hasil.set(u.id, { username: u.username, email: u.email, role: null });
    for (const r of roles) {
      const a = hasil.get(r.id_user);
      if (a) a.role = r.role.nama_role as RoleStaf;
    }
    return hasil;
  }

  /** Role staf (STAF_TU, KASIR, BENDAHARA) milik akun di jenjang ini, atau null bila tidak ada. Dibaca di dalam transaksi pemanggil. */
  private async peranStaf(tx: Prisma.TransactionClient, idUser: string, jenjang: Jenjang): Promise<RoleStaf | null> {
    const [baris] = await tx.$queryRaw<{ nama_role: string }[]>`
      SELECT r.nama_role FROM schema_yayasan.user_roles ur
      JOIN schema_yayasan.roles r ON r.id = ur.id_role
      JOIN schema_yayasan.unit_jenjang un ON un.id = ur.id_unit_jenjang
      WHERE ur.id_user = ${idUser}::uuid AND un.kode_jenjang = ${jenjang} AND r.nama_role = ANY(${[...ROLE_STAF_LIST]}::text[])
      LIMIT 1`;
    return baris ? (baris.nama_role as RoleStaf) : null;
  }

  async list(q: ListStafQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.StafWhereInput = {
      deleted_at: null,
      ...(q.is_active === undefined ? {} : { is_active: q.is_active }),
      ...saringanPegawai(q),
      ...(q.bagian ? { bagian: { contains: q.bagian, mode: 'insensitive' as const } } : {}),
      ...(q.q
        ? { OR: [{ nama_lengkap: { contains: q.q, mode: 'insensitive' } }, { nip: { contains: q.q, mode: 'insensitive' } }] }
        : {}),
    };
    const db = this.tenant.db;
    const [rows, total] = await Promise.all([
      db.staf.findMany({ where, orderBy: [{ nama_lengkap: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
      db.staf.count({ where }),
    ]);
    const akun = await this.akunDari(rows.map((r) => r.id_user));
    return paged(rows.map((r) => keStaf(r, akun.get(r.id_user) ?? AKUN_KOSONG)), page, limit, total);
  }

  async get(id: string) {
    const s = await this.tenant.db.staf.findFirst({ where: { id, deleted_at: null } });
    if (!s) throw new NotFoundException('Staf tidak ditemukan');
    return ok(keStaf(s, (await this.akunDari([s.id_user])).get(s.id_user) ?? AKUN_KOSONG));
  }

  async create(dto: CreateStafDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    const role: RoleStaf = dto.role ?? (bolehMemberiRole(aktor, 'STAF_TU') ? 'STAF_TU' : 'KASIR');
    pastikanBolehMemberiRole(aktor, role);
    const password_hash = await this.akun.hash(dto.password);
    try {
      const { s, username } = await this.tenant.transaksi(aktor, async (tx) => {
        if (dto.nip && (await tx.staf.findFirst({ where: { nip: dto.nip, deleted_at: null }, select: { id: true } }))) {
          throw new ConflictException('NIP sudah dipakai');
        }
        const akun = await this.akun.buat(tx, {
          jenjang, role, username: dto.username, email: dto.email, password_hash, nama_lengkap: dto.nama_lengkap, no_hp: dto.no_hp,
        });
        const baru = await tx.staf.create({
          data: {
            id_user: akun.id_user,
            nip: dto.nip ?? null,
            nama_lengkap: dto.nama_lengkap,
            jabatan: dto.jabatan ?? null,
            bagian: dto.bagian ?? null,
            status_kepegawaian: dto.status_kepegawaian ?? null,
            no_hp: dto.no_hp ?? null,
          },
        });
        return { s: baru, username: akun.username };
      });
      return ok(keStaf(s, { username, email: dto.email?.toLowerCase() ?? null, role }), 'Staf dibuat');
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException(PESAN_AKUN_BENTROK);
      throw e;
    }
  }

  /**
   * BUG-101 & BUG-074 (K-05): `is_active` true menjadi false mencabut role dan sesi login staf di jenjang ini (akun tetap ada), dan
   * false menjadi true memulihkannya dari jejak audit sesuai kewenangan aktor (KASIR oleh BENDAHARA/SUPER_ADMIN, BENDAHARA hanya
   * oleh SUPER_ADMIN, STAF_TU oleh ADMIN_JENJANG/STAF_TU/SUPER_ADMIN). Role di permintaan yang sama didahulukan.
   */
  async update(id: string, dto: UpdateStafDto, aktor: Aktor) {
    const jenjang = this.tenant.jenjang;
    try {
      const { s, id_user, pesan } = await this.tenant.transaksi(aktor, async (tx) => {
        const lama = await tx.staf.findFirst({ where: { id, deleted_at: null } });
        if (!lama) throw new NotFoundException('Staf tidak ditemukan');
        const sekarang = await this.peranStaf(tx, lama.id_user, jenjang);
        pastikanBolehMengelola(aktor, sekarang);
        if (dto.role) {
          pastikanBolehMemberiRole(aktor, dto.role);
          // Cegah eskalasi diri sendiri: role akun yang sedang dipakai tidak boleh diganti lewat route ini.
          if (lama.id_user === aktor.id && dto.role !== sekarang) {
            throw new ForbiddenException('Anda tidak boleh mengubah role akun Anda sendiri');
          }
        }
        if (dto.nip && dto.nip !== lama.nip
          && (await tx.staf.findFirst({ where: { nip: dto.nip, deleted_at: null, id: { not: id } }, select: { id: true } }))) {
          throw new ConflictException('NIP sudah dipakai');
        }
        await this.akun.ubahProfil(tx, lama.id_user, { nama_lengkap: dto.nama_lengkap, email: dto.email, no_hp: dto.no_hp });
        if (dto.role) {
          if (sekarang) await this.akun.gantiRole(tx, lama.id_user, sekarang, dto.role, jenjang);
          else await this.akun.beriRole(tx, lama.id_user, dto.role, jenjang);
        }
        const baru = await tx.staf.update({
          where: { id },
          data: {
            nip: dto.nip, nama_lengkap: dto.nama_lengkap, jabatan: dto.jabatan, bagian: dto.bagian,
            status_kepegawaian: dto.status_kepegawaian, no_hp: dto.no_hp, is_active: dto.is_active,
          },
        });
        let pesan = 'Staf diperbarui';
        if (lama.is_active && dto.is_active === false) {
          await this.akun.hentikan(tx, { aktorId: aktor.id, tabel: 'staf', idProfil: id, idUser: lama.id_user, roles: ROLE_STAF_LIST, jenjang });
          pesan = 'Staf dinonaktifkan: role dan sesi login di jenjang ini dicabut';
        } else if (!lama.is_active && dto.is_active === true) {
          pesan = 'Staf diaktifkan kembali';
          const jejak = await this.akun.jejakNonaktif(tx, 'staf', id, ROLE_STAF_LIST);
          let pulih: Role[] = [];
          // Sudah punya role (dinonaktifkan lewat jalur lama) atau role baru diberikan di permintaan ini: tidak ada role yang dipulihkan.
          if (!sekarang && !dto.role) {
            const boleh = jejak.roles.filter((r) => bolehMemberiRole(aktor, r as RoleStaf));
            const ditahan = jejak.roles.filter((r) => !boleh.includes(r));
            if (boleh.length) {
              pulih = boleh;
              pesan = ditahan.length
                ? `Staf diaktifkan kembali sebagai ${boleh.join(', ')}: role ${ditahan.join(', ')} tidak dipulihkan otomatis karena di luar kewenangan Anda`
                : 'Staf diaktifkan kembali: role di jenjang ini dipulihkan';
            } else if (bolehMemberiRole(aktor, 'STAF_TU')) {
              pulih = ['STAF_TU'];
              pesan = ditahan.length
                ? `Staf diaktifkan kembali sebagai STAF_TU: role ${ditahan.join(', ')} tidak dipulihkan otomatis karena di luar kewenangan Anda`
                : 'Staf diaktifkan kembali: role di jenjang ini dipulihkan';
            } else if (ditahan.length) {
              throw new ForbiddenException(`Role sebelumnya (${ditahan.join(', ')}) di luar kewenangan Anda untuk dipulihkan`);
            } else {
              pulih = ['KASIR'];
              pesan = 'Staf diaktifkan kembali: role di jenjang ini dipulihkan';
            }
          }
          // Akun yang ikut dinonaktifkan saat penonaktifan harus aktif lagi walau role diberikan lewat permintaan ini.
          await this.akun.pulihkan(tx, lama.id_user, pulih, jenjang, jejak.akunDinonaktifkan);
        }
        return { s: baru, id_user: lama.id_user, pesan };
      });
      return ok(keStaf(s, (await this.akunDari([id_user])).get(id_user) ?? AKUN_KOSONG), pesan);
    } catch (e) {
      if (bentrokUnik(e)) throw new ConflictException(PESAN_AKUN_BENTROK);
      throw e;
    }
  }

  async remove(id: string, aktor: Aktor) {
    const jenjang: Jenjang = this.tenant.jenjang;
    await this.tenant.transaksi(aktor, async (tx) => {
      const s = await tx.staf.findFirst({ where: { id, deleted_at: null } });
      if (!s) throw new NotFoundException('Staf tidak ditemukan');
      pastikanBolehMengelola(aktor, await this.peranStaf(tx, s.id_user, jenjang));
      await tx.staf.update({ where: { id }, data: { deleted_at: new Date(), is_active: false } });
      await this.akun.cabut(tx, s.id_user, [...ROLE_STAF_LIST], jenjang);
    });
    return ok(null, 'Staf dihapus');
  }
}
