import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional, UnprocessableEntityException } from '@nestjs/common';
import {
  AWALAN_USERNAME_ORTU, DOMAIN_EMAIL_SISWA, JENJANG_LIST, SANDI_MIN_PANJANG,
  type AlasanResetSandi, type BulkGenerateTanpaSandi, type BulkGenerateUsersResult, type Jenjang, type RiwayatResetSandi, type Role,
  type RoleAssignment, type RoleRef, type UnitJenjangRingkas, type UserRingkas,
} from '@siakad/shared-types';
import { paged, ok } from '../../common/api-result';
import { MemoryCache } from '../../common/cache';
import { SYSTEM_USER_ID } from '../../common/decorators/aktor.decorator';
import type { AuthUser } from '../../common/guards/access';
import type { Prisma } from '../../generated/yayasan';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { tenantStorage } from '../../prisma/tenant.context';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { PasswordService } from '../auth/password.service';
import { StatusAkunService } from '../auth/status-akun.service';
import type { BulkGenerateUsersDto, CreateUserDto, ListUsersQueryDto, ResetSandiDto, SetUserRolesDto, UpdateUserDto, UserRoleInputDto } from './user.dto';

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

/**
 * Masukan yang terlihat seperti NIS atau NISN: diawali digit, hanya digit dan pemisah umum, minimal 3 karakter. NIS dan NISN ada di schema jenjang
 * (BUG-104), jadi pencarian ke sana hanya berjalan untuk masukan seperti ini, bukan untuk setiap ketikan nama.
 */
export const miripNomorSiswa = (q?: string): string | null => {
  const t = q?.trim();
  return t && /^\d[\d./-]{2,}$/.test(t) ? t : null;
};

const INCLUDE = {
  user_roles: { include: { role: true, unit_jenjang: true } },
  user_jenjang_access: { include: { unit_jenjang: true } },
} as const;
type UserLengkap = Prisma.UserGetPayload<{ include: typeof INCLUDE }>;

const SELECT_RINGKAS = {
  id: true,
  username: true,
  nama_lengkap: true,
  email: true,
  no_hp: true,
  auth_provider: true,
  is_active: true,
  last_login_at: true,
  user_roles: { select: { role: { select: { nama_role: true } }, unit_jenjang: { select: { kode_jenjang: true } } } },
} as const;
type UserRingkasPayload = Prisma.UserGetPayload<{ select: typeof SELECT_RINGKAS }>;

/** Jenjang yang boleh dikelola/dilihat aktor. `null` = semua (DEVELOPER global, SUPER_ADMIN global, atau ADMIN_JENJANG global). */
export function jenjangKelola(actor: AuthUser): Jenjang[] | null {
  if (actor.roles.some((r) => (r.role === 'SUPER_ADMIN' || r.role === 'DEVELOPER') && r.jenjang === null)) return null;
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

const keRingkas = (u: UserRingkasPayload): UserRingkas => ({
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

/** Sandi awal USL-012 butir 2: tanggal lahir `ddMMyyyy` (lahir 5 November 2007 menjadi `05112007`). Kolom DATE dibaca sebagai UTC. */
export function sandiAwal(lahir: Date): string {
  const d = String(lahir.getUTCDate()).padStart(2, '0');
  const m = String(lahir.getUTCMonth() + 1).padStart(2, '0');
  return `${d}${m}${lahir.getUTCFullYear()}`;
}

const ROLE_ADMIN: Role[] = ['DEVELOPER', 'SUPER_ADMIN', 'YAYASAN', 'ADMIN_JENJANG'];
/** Role operasional yang boleh ditetapkan oleh ADMIN_JENJANG di jenjang wewenangnya (blokir global & keuangan K-05). */
export const ROLE_BOLEH_ADMIN_JENJANG: readonly Role[] = [
  'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'STAF_TU', 'GURU_BK',
  'WALI_KELAS', 'GURU', 'SEKRETARIS_KELAS', 'SISWA', 'ORANG_TUA',
];

@Injectable()
export class UserService {
  private readonly cacheRole = new MemoryCache<RoleRef[]>({ ttlMs: 5 * 60_000, maxEntries: 1 });
  private readonly cacheUnit = new MemoryCache<UnitJenjangRingkas[]>({ ttlMs: 5 * 60_000, maxEntries: 1 });

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly password: PasswordService,
    private readonly manager: PrismaManager,
    @Optional() private readonly statusAkun?: StatusAkunService,
  ) {}

  async list(q: ListUsersQueryDto, actor: AuthUser) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const scope = jenjangKelola(actor);
    const and: Prisma.UserWhereInput[] = [];
    if (scope) and.push(terkait(scope), { user_roles: { none: { role: { nama_role: { in: ['SUPER_ADMIN', 'DEVELOPER', 'YAYASAN'] } } } } });
    if (q.jenjang) and.push(terkait([q.jenjang]));
    if (q.role) and.push({ user_roles: { some: { role: { nama_role: q.role } } } });
    if (q.is_active !== undefined) and.push({ is_active: q.is_active });
    const cari = kondisiCariUser(q.q);
    if (cari) {
      // NIS dan NISN siswa ada di schema jenjang: id_user siswa yang cocok digabung ke pencarian yang sama (BUG-104).
      const idSiswa = await this.idUserSiswa(q.q, scope, q.jenjang);
      and.push(idSiswa.length ? { OR: [cari, { id: { in: idSiswa } }] } : cari);
    }
    const where: Prisma.UserWhereInput = { deleted_at: null, id: { not: SYSTEM_USER_ID }, AND: and };
    const db = this.tenant.yayasan;
    const [rows, total] = await Promise.all([
      db.user.findMany({ where, select: SELECT_RINGKAS, orderBy: { nama_lengkap: 'asc' }, skip: (page - 1) * limit, take: limit }),
      db.user.count({ where }),
    ]);
    return paged(rows.map(keRingkas), page, limit, total);
  }

  /** id_user siswa yang NIS atau NISN-nya memuat `q`, hanya di jenjang dalam cakupan aktor (dan `jenjang` bila diminta). */
  private async idUserSiswa(q: string | undefined, scope: Jenjang[] | null, jenjang?: Jenjang): Promise<string[]> {
    const nomor = miripNomorSiswa(q);
    if (!nomor) return [];
    const target = (jenjang ? [jenjang] : [...JENJANG_LIST]).filter((j) => !scope || scope.includes(j));
    const baris = await Promise.all(target.map((j) => this.manager.jenjang(j).siswa.findMany({
      where: { deleted_at: null, OR: [{ nis: { contains: nomor } }, { nisn: { contains: nomor } }] }, select: { id_user: true }, take: 100,
    })));
    return [...new Set(baris.flat().map((s) => s.id_user))];
  }

  /** Validasi & deduplikasi daftar role untuk POST /users dan PUT /users/:id/roles, dengan enforce allowlist + scope bagi ADMIN_JENJANG. */
  private async validasiRoleInput(rolesInput: UserRoleInputDto[], scope: Jenjang[] | null) {
    const db = this.tenant.yayasan;
    const unik = [...new Map(rolesInput.map((r) => [`${r.id_role}|${r.id_unit_jenjang ?? ''}`, r])).values()];
    if (!unik.length) return { unik, idUnit: [] as string[] };

    if (scope && unik.some((r) => !r.id_unit_jenjang)) {
      throw new ForbiddenException('Admin Jenjang tidak dapat menetapkan role global');
    }

    const idRole = [...new Set(unik.map((r) => r.id_role))];
    const idUnit = [...new Set(unik.flatMap((r) => (r.id_unit_jenjang ? [r.id_unit_jenjang] : [])))];
    const [roles, units] = await Promise.all([
      db.role.findMany({ where: { id: { in: idRole } }, select: { id: true, nama_role: true } }),
      idUnit.length
        ? db.unitJenjang.findMany({ where: { id: { in: idUnit } }, select: { id: true, kode_jenjang: true } })
        : Promise.resolve([]),
    ]);
    if (roles.length !== idRole.length) throw new BadRequestException('id_role tidak dikenal');
    if (roles.some((r) => r.nama_role === 'DEVELOPER')) {
      throw new ForbiddenException('Role DEVELOPER hanya dapat ditetapkan lewat bootstrap sistem');
    }
    if (units.length !== idUnit.length) throw new BadRequestException('id_unit_jenjang tidak dikenal');

    if (scope) {
      const roleDitolak = roles.find((r) => !ROLE_BOLEH_ADMIN_JENJANG.includes(r.nama_role as Role));
      if (roleDitolak) {
        throw new ForbiddenException(`Role ${roleDitolak.nama_role} hanya dapat ditetapkan oleh Super Admin`);
      }
      const unitDitolak = units.find((u) => !scope.includes(u.kode_jenjang as Jenjang));
      if (unitDitolak) {
        throw new ForbiddenException(`Unit jenjang ${unitDitolak.kode_jenjang} di luar wewenang Anda`);
      }
    }
    return { unik, idUnit };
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
    const { unik, idUnit } = await this.validasiRoleInput(dto.roles ?? [], scope);
    const password_hash = await this.password.hash(dto.password);

    const idUnitAkses = new Set<string>(idUnit);
    if (scope) {
      // ADMIN_JENJANG otomatis memberi akses ke jenjang wewenangnya agar user baru selalu terlihat di daftarnya.
      const unitScope = await db.unitJenjang.findMany({ where: { kode_jenjang: { in: scope } }, select: { id: true } });
      unitScope.forEach((x) => idUnitAkses.add(x.id));
    } else if (!unik.length) {
      // SUPER_ADMIN yang membuat user tanpa role awal dari konteks subdomain jenjang (`X-Jenjang`):
      // kaitkan ke unit aktif agar tidak hilang dari filter jenjang maupun pandangan ADMIN_JENJANG.
      const jenjangAktif = tenantStorage.getStore()?.jenjang;
      if (jenjangAktif) {
        const unitAktif = await db.unitJenjang.findMany({ where: { kode_jenjang: { in: [jenjangAktif] } }, select: { id: true } });
        unitAktif.forEach((x) => idUnitAkses.add(x.id));
      }
    }
    const unitIds = [...idUnitAkses];

    try {
      const u = await this.txYayasan(actor, (tx) =>
        tx.user.create({
          data: {
            username: dto.username, nama_lengkap: dto.nama_lengkap, email, no_hp: dto.no_hp, password_hash,
            ...(unik.length
              ? { user_roles: { create: unik.map((r) => ({ id_role: r.id_role, id_unit_jenjang: r.id_unit_jenjang ?? null })) } }
              : {}),
            user_jenjang_access: { create: unitIds.map((id_unit_jenjang, i) => ({ id_unit_jenjang, is_primary: i === 0 })) },
          },
          select: SELECT_RINGKAS,
        }));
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
      const u = await this.txYayasan(actor, (tx) =>
        tx.user.update({
          where: { id },
          data: { nama_lengkap: dto.nama_lengkap, email, no_hp: dto.no_hp, is_active: dto.is_active },
          select: SELECT_RINGKAS,
        }));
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
    await this.txYayasan(actor, async (tx) => {
      await tx.user.update({ where: { id }, data: { deleted_at: new Date(), is_active: false } });
      await tx.refreshToken.updateMany({ where: { id_user: id, is_revoked: false }, data: { is_revoked: true } });
    });
    this.statusAkun?.lupakan(id); // BUG-043
    return ok(null, 'User dihapus');
  }

  /** Mengatur daftar role user. SUPER_ADMIN penuh; ADMIN_JENJANG hanya role operasional di jenjangnya (mempertahankan role lain/keuangan). PRM-01: DEVELOPER tidak dapat diubah lewat API. */
  async setRoles(id: string, dto: SetUserRolesDto, actor: AuthUser) {
    const target = await this.muatDanPeriksa(id, actor);
    if (target.user_roles.some((r) => r.role.nama_role === 'DEVELOPER')) {
      throw new ForbiddenException('Role akun DEVELOPER tidak dapat diubah lewat aplikasi');
    }
    const scope = jenjangKelola(actor);
    if (scope) {
      if (id === actor.sub) {
        throw new ForbiddenException('Tidak bisa mengubah role akun sendiri');
      }
      if (target.user_roles.some((r) => ROLE_ADMIN.includes(r.role.nama_role as Role))) {
        throw new ForbiddenException('Role akun admin atau yayasan hanya dapat diubah oleh Super Admin');
      }
    }
    const { unik, idUnit } = await this.validasiRoleInput(dto.roles, scope);
    await this.txYayasan(actor, async (tx) => {
      if (scope) {
        // Hanya ganti role operasional di jenjang wewenang ADMIN_JENJANG; role lintas jenjang & role khusus (KASIR/BENDAHARA/PUSTAKAWAN) tetap utuh.
        await tx.userRole.deleteMany({
          where: {
            id_user: id,
            unit_jenjang: { kode_jenjang: { in: scope } },
            role: { nama_role: { in: [...ROLE_BOLEH_ADMIN_JENJANG] } },
          },
        });
      } else {
        await tx.userRole.deleteMany({ where: { id_user: id } });
      }
      if (unik.length) {
        await tx.userRole.createMany({
          data: unik.map((r) => ({ id_user: id, id_role: r.id_role, id_unit_jenjang: r.id_unit_jenjang ?? null })),
          skipDuplicates: true,
        });
      }
      if (idUnit.length) {
        await tx.userJenjangAccess.createMany({
          data: idUnit.map((u) => ({ id_user: id, id_unit_jenjang: u })),
          skipDuplicates: true,
        });
      }
    });
    this.statusAkun?.lupakan(id);
    return ok(keRingkas(await this.muatDanPeriksa(id, actor)), 'Role diperbarui');
  }

  /**
   * POST /users/bulk-generate (PRM-09 / K-03, khusus DEVELOPER).
   * - SISWA & GURU (guru + staf): mengisi sandi awal `ddMMyyyy` bagi akun hasil impor yang belum punya sandi (`password_hash` null);
   *   data tanpa tanggal lahir dilaporkan di `tanpa_sandi[]`.
   * - ORTU: membuat akun `ortu.<NISN>` dengan `sandi_bersama` (langsung aktif) bagi orang tua yang belum punya akun.
   */
  async bulkGenerate(dto: BulkGenerateUsersDto, actor: AuthUser) {
    const jenjang = dto.jenjang ?? tenantStorage.getStore()?.jenjang;
    if (!jenjang) throw new BadRequestException('Pilih jenjang atau kirim header X-Jenjang');
    if (dto.sumber === 'ORTU' && (!dto.sandi_bersama || dto.sandi_bersama.length < SANDI_MIN_PANJANG || dto.sandi_bersama.length > 72)) {
      throw new UnprocessableEntityException([{ field: 'sandi_bersama', message: `Sandi bersama wajib ${SANDI_MIN_PANJANG}-72 karakter` }]);
    }

    const dbJenjang = this.manager.jenjang(jenjang);
    const dbYayasan = this.tenant.yayasan;
    let dibuat = 0;
    let dilewati = 0;
    const tanpa_sandi: BulkGenerateTanpaSandi[] = [];

    if (dto.sumber === 'SISWA') {
      const daftar = await dbJenjang.siswa.findMany({
        where: { deleted_at: null },
        select: { id: true, id_user: true, nisn: true, nama_lengkap: true, tanggal_lahir: true },
      });
      const users = daftar.length
        ? await dbYayasan.user.findMany({ where: { id: { in: daftar.map((s) => s.id_user) }, deleted_at: null }, select: { id: true, password_hash: true, email: true } })
        : [];
      const petaUser = new Map(users.map((u) => [u.id, u]));
      for (const s of daftar) {
        const u = petaUser.get(s.id_user);
        if (!u || u.password_hash) { dilewati += 1; continue; }
        if (!s.tanggal_lahir) { tanpa_sandi.push({ id_sumber: s.id, nama_lengkap: s.nama_lengkap, alasan: 'TANPA_TANGGAL_LAHIR' }); continue; }
        const password_hash = await this.password.hash(sandiAwal(s.tanggal_lahir));
        const emailBaru = !u.email && s.nisn ? `${s.nisn}@${DOMAIN_EMAIL_SISWA}`.toLowerCase() : undefined;
        try {
          await dbYayasan.user.update({ where: { id: u.id }, data: { password_hash, activated_at: null, is_active: true, ...(emailBaru ? { email: emailBaru } : {}) } });
        } catch (e) {
          if (bentrok(e) && emailBaru) {
            await dbYayasan.user.update({ where: { id: u.id }, data: { password_hash, activated_at: null, is_active: true } });
          } else {
            throw e;
          }
        }
        dibuat += 1;
      }
    } else if (dto.sumber === 'GURU') {
      const [gurus, stafs] = await Promise.all([
        dbJenjang.guru.findMany({ where: { deleted_at: null }, select: { id: true, id_user: true, nama_lengkap: true, tanggal_lahir: true } }),
        dbJenjang.staf.findMany({ where: { deleted_at: null }, select: { id: true, id_user: true, nama_lengkap: true } }),
      ]);
      const semuaId = [...new Set([...gurus.map((g) => g.id_user), ...stafs.map((st) => st.id_user)])];
      const users = semuaId.length
        ? await dbYayasan.user.findMany({ where: { id: { in: semuaId }, deleted_at: null }, select: { id: true, password_hash: true } })
        : [];
      const petaUser = new Map(users.map((u) => [u.id, u]));
      for (const g of gurus) {
        const u = petaUser.get(g.id_user);
        if (!u || u.password_hash) { dilewati += 1; continue; }
        if (!g.tanggal_lahir) { tanpa_sandi.push({ id_sumber: g.id, nama_lengkap: g.nama_lengkap, alasan: 'TANPA_TANGGAL_LAHIR' }); continue; }
        const password_hash = await this.password.hash(sandiAwal(g.tanggal_lahir));
        await dbYayasan.user.update({ where: { id: u.id }, data: { password_hash, activated_at: null, is_active: true } });
        dibuat += 1;
      }
      for (const st of stafs) {
        const u = petaUser.get(st.id_user);
        if (!u || u.password_hash) { dilewati += 1; continue; }
        tanpa_sandi.push({ id_sumber: st.id, nama_lengkap: st.nama_lengkap, alasan: 'TANPA_TANGGAL_LAHIR' });
      }
    } else {
      const [roleOrtu, unit] = await Promise.all([
        dbYayasan.role.findUnique({ where: { nama_role: 'ORANG_TUA' }, select: { id: true } }),
        dbYayasan.unitJenjang.findUnique({ where: { kode_jenjang: jenjang }, select: { id: true } }),
      ]);
      if (!roleOrtu || !unit) throw new BadRequestException('Referensi role ORANG_TUA atau unit jenjang belum tersedia');
      const password_hash = await this.password.hash(dto.sandi_bersama!);
      const ortus = await dbJenjang.orangTua.findMany({
        select: {
          id: true, id_user: true, nama_lengkap: true, no_hp: true,
          siswa_ortu: {
            where: { siswa: { deleted_at: null } },
            select: { siswa: { select: { nisn: true } } },
            orderBy: [{ is_wali_utama: 'desc' }, { created_at: 'asc' }],
            take: 1,
          },
        },
      });
      const kandidatUsername = ortus
        .filter((o) => !o.id_user && o.siswa_ortu[0]?.siswa?.nisn)
        .map((o) => `${AWALAN_USERNAME_ORTU}${o.siswa_ortu[0]!.siswa.nisn!}`);
      const existingSet =
        kandidatUsername.length && typeof dbYayasan.user.findMany === 'function'
          ? new Set(
              (
                await dbYayasan.user.findMany({
                  where: { username: { in: kandidatUsername }, deleted_at: null },
                  select: { username: true },
                })
              ).map((u) => u.username),
            )
          : null;
      for (const o of ortus) {
        if (o.id_user) { dilewati += 1; continue; }
        const nisn = o.siswa_ortu[0]?.siswa?.nisn;
        if (!nisn) { dilewati += 1; continue; }
        const username = `${AWALAN_USERNAME_ORTU}${nisn}`;
        const sudahAda = existingSet
          ? existingSet.has(username)
          : Boolean(await dbYayasan.user.findFirst({ where: { username, deleted_at: null }, select: { id: true } }));
        if (sudahAda) {
          dilewati += 1;
          continue;
        }
        if (existingSet) existingSet.add(username);
        const baru = await dbYayasan.user.create({
          data: {
            username,
            nama_lengkap: o.nama_lengkap,
            no_hp: o.no_hp,
            password_hash,
            activated_at: new Date(),
            is_active: true,
            user_roles: { create: [{ id_role: roleOrtu.id, id_unit_jenjang: unit.id }] },
            user_jenjang_access: { create: [{ id_unit_jenjang: unit.id, is_primary: true }] },
          },
          select: { id: true },
        });
        await dbJenjang.orangTua.update({ where: { id: o.id }, data: { id_user: baru.id } });
        dibuat += 1;
      }
    }

    if (typeof dbYayasan.$executeRaw === 'function') {
      const ringkasan = JSON.stringify({ jenjang, sumber: dto.sumber, dibuat, dilewati, tanpa_sandi: tanpa_sandi.length });
      await dbYayasan.$executeRaw`
        INSERT INTO schema_yayasan.audit_log (id_user, aksi, modul, tabel_target, data_sesudah)
        VALUES (${actor.sub}::uuid, 'BULK_GENERATE', 'user', 'users', ${ringkasan}::jsonb)`;
    }

    const hasil: BulkGenerateUsersResult = { dibuat, dilewati, tanpa_sandi };
    return ok(hasil, `Bulk generate ${dto.sumber} (${jenjang}): ${dibuat} dibuat, ${dilewati} dilewati`);
  }

  /** `GET /roles` (USL-025): referensi `id_role` untuk `POST /users` dan `PUT /users/:id/roles`. ADMIN_JENJANG hanya menerima role operasional. */
  async daftarRole(actor?: AuthUser) {
    const data = await this.cacheRole.getOrLoad('semua', async () => {
      const rows = await this.tenant.yayasan.role.findMany({ orderBy: [{ level_hierarki: 'desc' }, { nama_role: 'asc' }] });
      return rows.map((r): RoleRef => ({ id: r.id, nama_role: r.nama_role as Role, deskripsi: r.deskripsi, level_hierarki: r.level_hierarki }));
    });
    const scope = actor ? jenjangKelola(actor) : null;
    return ok(scope ? data.filter((r) => ROLE_BOLEH_ADMIN_JENJANG.includes(r.nama_role)) : data);
  }

  /** `GET /unit-jenjang` (USL-025): referensi `id_unit_jenjang` untuk `POST /users` dan `PUT /users/:id/roles`. ADMIN_JENJANG hanya menerima jenjang wewenangnya. */
  async daftarUnitJenjang(actor?: AuthUser) {
    const data = await this.cacheUnit.getOrLoad('semua', async () => {
      const rows = await this.tenant.yayasan.unitJenjang.findMany({ select: { id: true, kode_jenjang: true, nama_jenjang: true, is_active: true } });
      const urutan = (k: string) => {
        const i = (JENJANG_LIST as readonly string[]).indexOf(k);
        return i < 0 ? JENJANG_LIST.length : i;
      };
      return rows
        .sort((a, b) => urutan(a.kode_jenjang) - urutan(b.kode_jenjang) || a.kode_jenjang.localeCompare(b.kode_jenjang))
        .map((u): UnitJenjangRingkas => ({ id: u.id, kode_jenjang: u.kode_jenjang as Jenjang, nama_jenjang: u.nama_jenjang, is_active: u.is_active }));
    });
    const scope = actor ? jenjangKelola(actor) : null;
    return ok(scope ? data.filter((u) => scope.includes(u.kode_jenjang)) : data);
  }

  /**
   * POST /users/:id/reset-sandi (T2-05, BUG-035: "lupa sandi" diselesaikan admin, tanpa email). Sandi kembali ke sandi awal (tanggal lahir
   * `ddMMyyyy` dari data siswa atau guru), akun kembali belum aktif sehingga wajib ganti sandi saat login, semua sesi dicabut, satu baris
   * `riwayat_reset_sandi`. SA semua akun; AJ hanya akun yang seluruh aksesnya di jenjang AJ dan bukan akun admin; diri sendiri 403.
   * Akun orang tua (sandi bersama, butir 10) dan akun tanpa tanggal lahir (staf) ditolak 422: belum ada sandi awal untuk mereka.
   */
  async resetSandi(id: string, dto: ResetSandiDto, actor: AuthUser) {
    if (id === actor.sub) throw new ForbiddenException('Tidak boleh mereset sandi akun sendiri');
    if (dto.alasan === 'LAINNYA' && !dto.catatan?.trim()) {
      throw new UnprocessableEntityException([{ field: 'catatan', message: 'Catatan wajib diisi untuk alasan LAINNYA' }]);
    }
    const u = await this.periksaHakReset(id, actor);
    if (u.user_roles.some((r) => r.role.nama_role === 'ORANG_TUA')) {
      throw new UnprocessableEntityException('Akun orang tua memakai sandi bersama yang diatur Super Admin (bulk-generate Tahap 2), belum tersedia');
    }
    const lahir = await this.tanggalLahir(u);
    if (!lahir) {
      throw new UnprocessableEntityException('Tanggal lahir pemilik akun belum tercatat di data siswa atau guru. Lengkapi tanggal lahirnya dulu, lalu reset');
    }
    const password_hash = await this.password.hash(sandiAwal(lahir));
    await this.txYayasan(actor, async (tx) => {
      await tx.user.update({ where: { id }, data: { password_hash, activated_at: null } });
      await tx.refreshToken.updateMany({ where: { id_user: id, is_revoked: false }, data: { is_revoked: true } });
      await tx.riwayatResetSandi.create({ data: { id_user_target: id, id_admin: actor.sub, alasan: dto.alasan as AlasanResetSandi, catatan: dto.catatan?.trim() || null } });
    });
    this.statusAkun?.lupakan(id); // BUG-043: token lama (akses penuh) langsung ditolak di proses ini
    return ok(null, 'Sandi direset ke sandi awal (tanggal lahir ddmmyyyy). Pemilik akun wajib mengganti sandi saat login berikutnya');
  }

  /** GET /users/:id/riwayat-reset: hak sama dengan reset. Sandi tidak pernah disimpan atau dicatat. */
  async riwayatReset(id: string, actor: AuthUser) {
    await this.periksaHakReset(id, actor);
    const rows = await this.tenant.yayasan.riwayatResetSandi.findMany({
      where: { id_user_target: id },
      orderBy: { created_at: 'desc' },
      include: { admin: { select: { nama_lengkap: true } } },
      take: 50,
    });
    return ok(rows.map((r): RiwayatResetSandi => ({
      id: r.id, id_user_target: r.id_user_target, id_admin: r.id_admin, nama_admin: r.admin.nama_lengkap,
      alasan: r.alasan as AlasanResetSandi, catatan: r.catatan, id_permohonan: r.id_permohonan, created_at: r.created_at.toISOString(),
    })));
  }

  /** Aturan hak reset (`API_AND_DB_LOGIC.md` §1.2): di atas `muatDanPeriksa`, AJ tidak boleh menyentuh akun lintas jenjang atau akun admin. */
  private async periksaHakReset(id: string, actor: AuthUser): Promise<UserLengkap> {
    const u = await this.muatDanPeriksa(id, actor);
    const scope = jenjangKelola(actor);
    if (scope) {
      const jenjangUser = [
        ...u.user_jenjang_access.map((a) => a.unit_jenjang.kode_jenjang),
        ...u.user_roles.flatMap((r) => (r.unit_jenjang ? [r.unit_jenjang.kode_jenjang] : [])),
      ];
      if (jenjangUser.some((j) => !scope.includes(j as Jenjang))) {
        throw new ForbiddenException('Akun ini juga punya akses di jenjang lain: reset sandi dilakukan Super Admin');
      }
      if (u.user_roles.some((r) => ROLE_ADMIN.includes(r.role.nama_role as Role))) {
        throw new ForbiddenException('Akun admin hanya bisa direset Super Admin');
      }
    }
    return u;
  }

  /** Tanggal lahir pemilik akun dari data siswa atau guru di jenjang yang bisa diaksesnya (urut SD, SMP, MTS, SMA, SMKTR, SMKBM). */
  private async tanggalLahir(u: UserLengkap): Promise<Date | null> {
    const kode = new Set<string>([
      ...u.user_jenjang_access.map((a) => a.unit_jenjang.kode_jenjang),
      ...u.user_roles.flatMap((r) => (r.unit_jenjang ? [r.unit_jenjang.kode_jenjang] : [])),
    ]);
    for (const j of JENJANG_LIST.filter((x) => kode.has(x))) {
      const db = this.manager.jenjang(j);
      const s = await db.siswa.findFirst({ where: { id_user: u.id, deleted_at: null }, select: { tanggal_lahir: true } });
      if (s?.tanggal_lahir) return s.tanggal_lahir;
      const g = await db.guru.findFirst({ where: { id_user: u.id, deleted_at: null }, select: { tanggal_lahir: true } });
      if (g?.tanggal_lahir) return g.tanggal_lahir;
    }
    return null;
  }

  private txYayasan<T>(actor: AuthUser, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    if (typeof this.tenant.transaksiYayasan === 'function') {
      return this.tenant.transaksiYayasan({ id: actor.sub, roles: actor.roles.map((r) => r.role) }, fn);
    }
    return fn(this.tenant.yayasan as unknown as Prisma.TransactionClient);
  }

  private cabutSesi(id: string) {
    this.statusAkun?.lupakan(id); // BUG-043: proses ini langsung menolak token lama akun ini
    return this.tenant.yayasan.refreshToken.updateMany({ where: { id_user: id, is_revoked: false }, data: { is_revoked: true } });
  }

  /** 404 untuk user yang tidak ada, SYSTEM, atau di luar jenjang aktor (tidak membocorkan keberadaannya). PRM-01: akun DEVELOPER dilindungi dari non-DEVELOPER. */
  private async muatDanPeriksa(id: string, actor: AuthUser): Promise<UserLengkap> {
    const u = id === SYSTEM_USER_ID ? null : await this.tenant.yayasan.user.findFirst({ where: { id, deleted_at: null }, include: INCLUDE });
    if (!u) throw new NotFoundException('User tidak ditemukan');
    const targetDev = u.user_roles.some((r) => r.role.nama_role === 'DEVELOPER');
    const aktorDev = actor.roles.some((r) => r.role === 'DEVELOPER');
    if (targetDev && !aktorDev) throw new ForbiddenException('Tidak boleh mengubah akun DEVELOPER');
    const scope = jenjangKelola(actor);
    if (scope) {
      const jenjangUser = new Set<string>([
        ...u.user_jenjang_access.map((a) => a.unit_jenjang.kode_jenjang),
        ...u.user_roles.flatMap((r) => (r.unit_jenjang ? [r.unit_jenjang.kode_jenjang] : [])),
      ]);
      if (!scope.some((j) => jenjangUser.has(j))) throw new NotFoundException('User tidak ditemukan');
      if (u.user_roles.some((r) => r.role.nama_role === 'SUPER_ADMIN' || r.role.nama_role === 'YAYASAN')) {
        throw new ForbiddenException('Tidak boleh mengubah akun Super Admin atau Yayasan');
      }
    }
    return u;
  }
}
