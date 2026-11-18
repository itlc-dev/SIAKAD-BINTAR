import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { JENJANG_LIST, type Jenjang, type Role, type RoleAssignment, type RoleRef, type UnitJenjangRingkas, type UserRingkas } from '@siakad/shared-types';
import { paged, ok } from '../../common/api-result';
import { SYSTEM_USER_ID } from '../../common/decorators/aktor.decorator';
import type { AuthUser } from '../../common/guards/access';
import type { Prisma } from '../../generated/yayasan';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { PasswordService } from '../auth/password.service';
import type { CreateUserDto, ListUsersQueryDto, SetUserRolesDto, UpdateUserDto } from './user.dto';

/** Kondisi pencarian GET /users: nama lengkap, username, atau email. `contains` Prisma meloloskan karakter khusus LIKE (% dan _). */
export const kondisiCariUser = (q?: string): Prisma.UserWhereInput | null => {
  const t = q?.trim();
  if (!t) return null;
  return {
    OR: [
      { nama_lengkap: { contains: t, mode: 'insensitive' } },
      { username: { contains: t, mode: 'insensitive' } },
      { email: { contains: t, mode: 'insensitive' } },
    ],
  };
};

const INCLUDE = {
  user_roles: { include: { role: true, unit_jenjang: true } },
  user_jenjang_access: { include: { unit_jenjang: true } },
} as const;
type UserLengkap = Prisma.UserGetPayload<{ include: typeof INCLUDE }>;

/** Jenjang yang boleh dikelola aktor. `null` = semua (SUPER_ADMIN, atau ADMIN_JENJANG global). */
export function jenjangKelola(actor: AuthUser): Jenjang[] | null {
  if (actor.roles.some((r) => r.role === 'SUPER_ADMIN' && r.jenjang === null)) return null;
  const aj = actor.roles.filter((r) => r.role === 'ADMIN_JENJANG');
  if (aj.some((r) => r.jenjang === null)) return null;
  return aj.map((r) => r.jenjang as Jenjang);
}

const terkait = (kode: Jenjang[]): Prisma.UserWhereInput => ({
  OR: [
    { user_jenjang_access: { some: { unit_jenjang: { kode_jenjang: { in: kode } } } } },
    { user_roles: { some: { unit_jenjang: { kode_jenjang: { in: kode } } } } },
  ],
});

const keRingkas = (u: UserLengkap): UserRingkas => ({
  id: u.id,
  username: u.username,
  nama_lengkap: u.nama_lengkap,
  email: u.email,
  no_hp: u.no_hp,
  auth_provider: u.auth_provider as UserRingkas['auth_provider'],
  is_active: u.is_active,
  last_login_at: u.last_login_at?.toISOString() ?? null,
  roles: u.user_roles.map((r): RoleAssignment => ({
    role: r.role.nama_role as Role,
    jenjang: (r.unit_jenjang?.kode_jenjang ?? null) as Jenjang | null,
  })),
});

const bentrok = (e: unknown) => (e as { code?: string })?.code === 'P2002';

@Injectable()
export class UserService {
  constructor(private readonly tenant: TenantPrisma, private readonly password: PasswordService) {}

  async list(q: ListUsersQueryDto, actor: AuthUser) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const scope = jenjangKelola(actor);
    const and: Prisma.UserWhereInput[] = [];
    if (scope) and.push(terkait(scope), { user_roles: { none: { role: { nama_role: 'SUPER_ADMIN' } } } });
    if (q.jenjang) and.push(terkait([q.jenjang]));
    if (q.role) and.push({ user_roles: { some: { role: { nama_role: q.role } } } });
    const cari = kondisiCariUser(q.q);
    if (cari) and.push(cari);
    const where: Prisma.UserWhereInput = { deleted_at: null, id: { not: SYSTEM_USER_ID }, AND: and };
    const db = this.tenant.yayasan;
    const [rows, total] = await Promise.all([
      db.user.findMany({ where, include: INCLUDE, orderBy: { nama_lengkap: 'asc' }, skip: (page - 1) * limit, take: limit }),
      db.user.count({ where }),
    ]);
    return paged(rows.map(keRingkas), page, limit, total);
  }

  async create(dto: CreateUserDto, actor: AuthUser) {
    const db = this.tenant.yayasan;
    const scope = jenjangKelola(actor);
    const email = dto.email?.trim().toLowerCase();
    // UNIQUE-nya parsial (KEP-04), jadi dicek dengan findFirst. P2002 di bawah menangkap balapan antar-request.
    if (await db.user.findFirst({ where: { username: dto.username, deleted_at: null }, select: { id: true } })) {
      throw new ConflictException('Username sudah dipakai');
    }
    if (email && await db.user.findFirst({ where: { email, deleted_at: null }, select: { id: true } })) {
      throw new ConflictException('Email sudah dipakai');
    }
    const password_hash = await this.password.hash(dto.password);
    // ADMIN_JENJANG yang membuat user otomatis memberi akses ke jenjangnya, kalau tidak user baru tidak terlihat olehnya.
    const unit = scope ? await db.unitJenjang.findMany({ where: { kode_jenjang: { in: scope } }, select: { id: true } }) : [];
    try {
      const u = await db.user.create({
        data: {
          username: dto.username, nama_lengkap: dto.nama_lengkap, email, no_hp: dto.no_hp, password_hash,
          user_jenjang_access: { create: unit.map((x, i) => ({ id_unit_jenjang: x.id, is_primary: i === 0 })) },
        },
        include: INCLUDE,
      });
      return ok(keRingkas(u), 'User dibuat');
    } catch (e) {
      if (bentrok(e)) throw new ConflictException('Username atau email sudah dipakai');
      throw e;
    }
  }

  async update(id: string, dto: UpdateUserDto, actor: AuthUser) {
    const db = this.tenant.yayasan;
    await this.muatDanPeriksa(id, actor);
    // `null` mengosongkan email (BUG-036); username tetap ada, jadi login tidak terdampak.
    const email = dto.email === null ? null : dto.email?.trim().toLowerCase();
    if (email && await db.user.findFirst({ where: { email, deleted_at: null, id: { not: id } }, select: { id: true } })) {
      throw new ConflictException('Email sudah dipakai');
    }
    try {
      const u = await db.user.update({
        where: { id },
        data: { nama_lengkap: dto.nama_lengkap, email, no_hp: dto.no_hp, is_active: dto.is_active },
        include: INCLUDE,
      });
      if (dto.is_active === false) await this.cabutSesi(id);
      return ok(keRingkas(u));
    } catch (e) {
      if (bentrok(e)) throw new ConflictException('Email sudah dipakai');
      throw e;
    }
  }

  /** Soft delete. Sesi dicabut supaya token yang beredar tidak bisa di-refresh. */
  async remove(id: string, actor: AuthUser) {
    if (id === actor.sub) throw new BadRequestException('Tidak bisa menghapus akun sendiri');
    await this.muatDanPeriksa(id, actor);
    const db = this.tenant.yayasan;
    await db.$transaction([
      db.user.update({ where: { id }, data: { deleted_at: new Date(), is_active: false } }),
      db.refreshToken.updateMany({ where: { id_user: id, is_revoked: false }, data: { is_revoked: true } }),
    ]);
    return ok(null, 'User dihapus');
  }

  /** Mengganti seluruh daftar role (SUPER_ADMIN). Akses jenjang ditambahkan untuk setiap role berjenjang. */
  async setRoles(id: string, dto: SetUserRolesDto, actor: AuthUser) {
    const db = this.tenant.yayasan;
    await this.muatDanPeriksa(id, actor);
    const unik = [...new Map(dto.roles.map((r) => [`${r.id_role}|${r.id_unit_jenjang ?? ''}`, r])).values()];
    const idRole = [...new Set(unik.map((r) => r.id_role))];
    const idUnit = [...new Set(unik.flatMap((r) => (r.id_unit_jenjang ? [r.id_unit_jenjang] : [])))];
    const [roles, units] = await Promise.all([
      db.role.findMany({ where: { id: { in: idRole } }, select: { id: true } }),
      db.unitJenjang.findMany({ where: { id: { in: idUnit } }, select: { id: true } }),
    ]);
    if (roles.length !== idRole.length) throw new BadRequestException('id_role tidak dikenal');
    if (units.length !== idUnit.length) throw new BadRequestException('id_unit_jenjang tidak dikenal');
    await db.$transaction([
      db.userRole.deleteMany({ where: { id_user: id } }),
      db.userRole.createMany({ data: unik.map((r) => ({ id_user: id, id_role: r.id_role, id_unit_jenjang: r.id_unit_jenjang ?? null })) }),
      db.userJenjangAccess.createMany({ data: idUnit.map((u) => ({ id_user: id, id_unit_jenjang: u })), skipDuplicates: true }),
    ]);
    return ok(keRingkas(await this.muatDanPeriksa(id, actor)), 'Role diperbarui');
  }

  /** `GET /roles` (USL-025): referensi `id_role` untuk `PUT /users/:id/roles`. Tertinggi dulu, seri diurutkan nama. */
  async daftarRole() {
    const rows = await this.tenant.yayasan.role.findMany({ orderBy: [{ level_hierarki: 'desc' }, { nama_role: 'asc' }] });
    return ok(rows.map((r): RoleRef => ({ id: r.id, nama_role: r.nama_role as Role, deskripsi: r.deskripsi, level_hierarki: r.level_hierarki })));
  }

  /** `GET /unit-jenjang` (USL-025): referensi `id_unit_jenjang` untuk `PUT /users/:id/roles`, urut `JENJANG_LIST`. */
  async daftarUnitJenjang() {
    const rows = await this.tenant.yayasan.unitJenjang.findMany({ select: { id: true, kode_jenjang: true, nama_jenjang: true, is_active: true } });
    const urutan = (k: string) => {
      const i = (JENJANG_LIST as readonly string[]).indexOf(k);
      return i < 0 ? JENJANG_LIST.length : i;
    };
    return ok(rows
      .sort((a, b) => urutan(a.kode_jenjang) - urutan(b.kode_jenjang) || a.kode_jenjang.localeCompare(b.kode_jenjang))
      .map((u): UnitJenjangRingkas => ({ id: u.id, kode_jenjang: u.kode_jenjang as Jenjang, nama_jenjang: u.nama_jenjang, is_active: u.is_active })));
  }

  private cabutSesi(id: string) {
    return this.tenant.yayasan.refreshToken.updateMany({ where: { id_user: id, is_revoked: false }, data: { is_revoked: true } });
  }

  /** 404 untuk user yang tidak ada, SYSTEM, atau di luar jenjang aktor (tidak membocorkan keberadaannya). */
  private async muatDanPeriksa(id: string, actor: AuthUser): Promise<UserLengkap> {
    const u = id === SYSTEM_USER_ID ? null : await this.tenant.yayasan.user.findFirst({ where: { id, deleted_at: null }, include: INCLUDE });
    if (!u) throw new NotFoundException('User tidak ditemukan');
    const scope = jenjangKelola(actor);
    if (scope) {
      const jenjangUser = new Set<string>([
        ...u.user_jenjang_access.map((a) => a.unit_jenjang.kode_jenjang),
        ...u.user_roles.flatMap((r) => (r.unit_jenjang ? [r.unit_jenjang.kode_jenjang] : [])),
      ]);
      if (!scope.some((j) => jenjangUser.has(j))) throw new NotFoundException('User tidak ditemukan');
      if (u.user_roles.some((r) => r.role.nama_role === 'SUPER_ADMIN')) throw new ForbiddenException('Tidak boleh mengubah SUPER_ADMIN');
    }
    return u;
  }
}
