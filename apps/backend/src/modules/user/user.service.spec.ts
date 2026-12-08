import 'reflect-metadata';
import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { ROLES, type AuthUser } from '../../common/guards/access';
import { tenantStorage } from '../../prisma/tenant.context';
import { UserController } from './user.controller';
import { ROLE_BOLEH_ADMIN_JENJANG, UserService, jenjangKelola, kondisiCariUser, miripNomorSiswa } from './user.service';

const user = (roles: AuthUser['roles']): AuthUser => ({ sub: 'u', jenjang: [], roles });

describe('jenjangKelola (batas ADMIN_JENJANG)', () => {
  it('SUPER_ADMIN global = semua jenjang (null)', () => {
    expect(jenjangKelola(user([{ role: 'SUPER_ADMIN', jenjang: null }]))).toBeNull();
  });
  it('ADMIN_JENJANG hanya jenjang yang dipegangnya', () => {
    expect(jenjangKelola(user([{ role: 'ADMIN_JENJANG', jenjang: 'SD' }, { role: 'ADMIN_JENJANG', jenjang: 'SMKTR' }]))).toEqual(['SD', 'SMKTR']);
  });
  it('ADMIN_JENJANG global = semua jenjang', () => {
    expect(jenjangKelola(user([{ role: 'ADMIN_JENJANG', jenjang: null }]))).toBeNull();
  });
  it('role lain tidak memberi hak kelola apa pun', () => {
    expect(jenjangKelola(user([{ role: 'GURU', jenjang: 'SD' }]))).toEqual([]);
  });
});

describe('kondisiCariUser (GET /users?q=)', () => {
  it('q kosong atau spasi tidak menambah kondisi', () => {
    expect(kondisiCariUser(undefined)).toBeNull();
    expect(kondisiCariUser('   ')).toBeNull();
  });
  it('mencari nama lengkap, username, dan email tanpa membedakan huruf besar-kecil', () => {
    expect(kondisiCariUser('  Budi ')).toEqual({
      OR: [
        { nama_lengkap: { contains: 'Budi', mode: 'insensitive' } },
        { username: { contains: 'Budi', mode: 'insensitive' } },
        { email: { contains: 'Budi', mode: 'insensitive' } },
      ],
    });
  });
});

describe('referensi untuk "Kelola role" (USL-025, BUG-006)', () => {
  const tgl = new Date('2026-11-12T00:00:00.000Z');
  const svc = (yayasan: Record<string, unknown>) => new UserService({ yayasan } as never, {} as never, {} as never);

  it('GET /roles: urut level_hierarki tertinggi dulu, bentuk RoleRef', async () => {
    let urut: unknown;
    const r = await svc({
      role: {
        findMany: async (q: { orderBy: unknown }) => {
          urut = q.orderBy;
          return [{ id: 'r-1', nama_role: 'SUPER_ADMIN', deskripsi: 'Admin', level_hierarki: 100, created_at: tgl }];
        },
      },
    }).daftarRole();
    expect(urut).toEqual([{ level_hierarki: 'desc' }, { nama_role: 'asc' }]);
    expect(r.data).toEqual([{ id: 'r-1', nama_role: 'SUPER_ADMIN', deskripsi: 'Admin', level_hierarki: 100 }]);
  });

  it('GET /unit-jenjang: urut JENJANG_LIST (SD, SMP, MTS, SMA, SMKTR, SMKBM, DEMO), kode tak dikenal di akhir', async () => {
    const unit = (kode: string) => ({ id: `u-${kode}`, kode_jenjang: kode, nama_jenjang: kode, is_active: true });
    const r = await svc({ unitJenjang: { findMany: async () => ['SMKTR', 'XYZ', 'SD', 'SMA', 'MTS', 'SMP'].map(unit) } }).daftarUnitJenjang();
    expect(r.data.map((u) => u.kode_jenjang)).toEqual(['SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'XYZ']);
    expect(r.data[0]).toEqual({ id: 'u-SD', kode_jenjang: 'SD', nama_jenjang: 'SD', is_active: true });
  });

  it('ADMIN_JENJANG: GET /roles tersaring ke role operasional; GET /unit-jenjang tersaring ke jenjang wewenang', async () => {
    const ajSd: AuthUser = { sub: 'aj-sd', jenjang: ['SD'], roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] };
    const semuaRole = ['DEVELOPER', 'SUPER_ADMIN', 'YAYASAN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'GURU', 'KASIR', 'BENDAHARA', 'PUSTAKAWAN', 'SISWA']
      .map((nama_role, i) => ({ id: `r-${i}`, nama_role, deskripsi: nama_role, level_hierarki: 100 - i }));
    const s = svc({
      role: { findMany: async () => semuaRole },
      unitJenjang: {
        findMany: async () => [
          { id: 'u-sd', kode_jenjang: 'SD', nama_jenjang: 'SD', is_active: true },
          { id: 'u-smp', kode_jenjang: 'SMP', nama_jenjang: 'SMP', is_active: true },
        ],
      },
    });
    const roles = await s.daftarRole(ajSd);
    expect(roles.data.map((r) => r.nama_role)).toEqual(['KEPALA_SEKOLAH', 'GURU', 'SISWA']);
    const units = await s.daftarUnitJenjang(ajSd);
    expect(units.data.map((u) => u.kode_jenjang)).toEqual(['SD']);
  });
});

describe('UserService create & setRoles dengan RBAC ADMIN_JENJANG & konteks X-Jenjang', () => {
  const sa: AuthUser = { sub: 'sa-1', jenjang: ['SD', 'SMP'], roles: [{ role: 'SUPER_ADMIN', jenjang: null }] };
  const ajSd: AuthUser = { sub: 'aj-sd', jenjang: ['SD'], roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] };
  const roleMap: Record<string, { id: string; nama_role: string }> = {
    'r-guru': { id: 'r-guru', nama_role: 'GURU' },
    'r-tu': { id: 'r-tu', nama_role: 'STAF_TU' },
    'r-kasir': { id: 'r-kasir', nama_role: 'KASIR' },
    'r-bend': { id: 'r-bend', nama_role: 'BENDAHARA' },
    'r-pus': { id: 'r-pus', nama_role: 'PUSTAKAWAN' },
    'r-aj': { id: 'r-aj', nama_role: 'ADMIN_JENJANG' },
    'r-yay': { id: 'r-yay', nama_role: 'YAYASAN' },
    'r-sa': { id: 'r-sa', nama_role: 'SUPER_ADMIN' },
    'r-dev': { id: 'r-dev', nama_role: 'DEVELOPER' },
  };
  const unitMap: Record<string, { id: string; kode_jenjang: string }> = {
    'u-sd': { id: 'u-sd', kode_jenjang: 'SD' },
    'u-smp': { id: 'u-smp', kode_jenjang: 'SMP' },
  };

  function buatHarness(targetOverride?: Record<string, unknown>) {
    const log: { create?: unknown; deleteMany?: unknown; createManyRoles?: unknown; createManyAccess?: unknown; lupakan: string[] } = { lupakan: [] };
    const target = {
      id: 'u-target', username: 'guru.baru', nama_lengkap: 'Guru Baru', email: null, no_hp: null,
      auth_provider: 'LOCAL', is_active: true, last_login_at: null, deleted_at: null,
      user_roles: [{ role: { nama_role: 'GURU' }, unit_jenjang: { kode_jenjang: 'SD' } }],
      user_jenjang_access: [{ unit_jenjang: { kode_jenjang: 'SD' } }],
      ...targetOverride,
    };
    const yayasan = {
      user: {
        findFirst: async (q: { where?: { id?: string } }) => (q.where?.id ? target : null),
        create: async (args: { data: Record<string, unknown> }) => {
          log.create = args.data;
          return { ...target, id: 'u-baru', username: args.data.username, nama_lengkap: args.data.nama_lengkap, user_roles: [] };
        },
      },
      role: {
        findMany: async (q: { where: { id: { in: string[] } } }) =>
          q.where.id.in.map((id) => roleMap[id]).filter(Boolean),
      },
      unitJenjang: {
        findMany: async (q: { where: { id?: { in: string[] }; kode_jenjang?: { in: string[] } } }) => {
          if (q.where.id?.in) return q.where.id.in.map((id) => unitMap[id]).filter(Boolean);
          if (q.where.kode_jenjang?.in) {
            return Object.values(unitMap).filter((u) => q.where.kode_jenjang!.in.includes(u.kode_jenjang));
          }
          return [];
        },
      },
      userRole: {
        deleteMany: async (args: unknown) => { log.deleteMany = args; return { count: 1 }; },
        createMany: async (args: unknown) => { log.createManyRoles = args; return { count: 1 }; },
      },
      userJenjangAccess: {
        createMany: async (args: unknown) => { log.createManyAccess = args; return { count: 1 }; },
      },
    };
    const statusAkun = { lupakan: (id: string) => { log.lupakan.push(id); } };
    const svc = new UserService({ yayasan } as never, { hash: async (p: string) => `h(${p})` } as never, {} as never, statusAkun as never);
    return { svc, log };
  }

  it('POST /users dengan roles atomik: ADMIN_JENJANG sukses memberi role operasional di jenjangnya, ditolak untuk role global/keuangan/lain', async () => {
    const h = buatHarness();
    await h.svc.create(
      { username: 'guru.sd1', nama_lengkap: 'Guru SD', password: 'Password#1', roles: [{ id_role: 'r-guru', id_unit_jenjang: 'u-sd' }] },
      ajSd,
    );
    expect(h.log.create).toMatchObject({
      user_roles: { create: [{ id_role: 'r-guru', id_unit_jenjang: 'u-sd' }] },
      user_jenjang_access: { create: [{ id_unit_jenjang: 'u-sd', is_primary: true }] },
    });

    for (const idRole of ['r-kasir', 'r-bend', 'r-pus', 'r-aj', 'r-yay', 'r-sa', 'r-dev']) {
      await expect(
        buatHarness().svc.create(
          { username: 'uji.tolak', nama_lengkap: 'Uji', password: 'Password#1', roles: [{ id_role: idRole, id_unit_jenjang: 'u-sd' }] },
          ajSd,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
    await expect(
      buatHarness().svc.create(
        { username: 'uji.global', nama_lengkap: 'Uji', password: 'Password#1', roles: [{ id_role: 'r-guru', id_unit_jenjang: null }] },
        ajSd,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      buatHarness().svc.create(
        { username: 'uji.smp', nama_lengkap: 'Uji', password: 'Password#1', roles: [{ id_role: 'r-guru', id_unit_jenjang: 'u-smp' }] },
        ajSd,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('POST /users oleh SUPER_ADMIN: memakai X-Jenjang bila tanpa roles agar user tidak hilang, dan tidak membocorkan unit pada role global YAYASAN', async () => {
    const hTanpaRole = buatHarness();
    await tenantStorage.run({ jenjang: 'SD', verified: false }, () =>
      hTanpaRole.svc.create({ username: 'baru.sa', nama_lengkap: 'Baru SA', password: 'Password#1' }, sa),
    );
    expect(hTanpaRole.log.create).toMatchObject({
      user_jenjang_access: { create: [{ id_unit_jenjang: 'u-sd', is_primary: true }] },
    });

    const hGlobal = buatHarness();
    await tenantStorage.run({ jenjang: 'SD', verified: false }, () =>
      hGlobal.svc.create(
        { username: 'pengurus.y', nama_lengkap: 'Pengurus', password: 'Password#1', roles: [{ id_role: 'r-yay', id_unit_jenjang: null }] },
        sa,
      ),
    );
    expect(hGlobal.log.create).toMatchObject({
      user_roles: { create: [{ id_role: 'r-yay', id_unit_jenjang: null }] },
      user_jenjang_access: { create: [] },
    });
  });

  it('PUT /users/:id/roles oleh ADMIN_JENJANG: hanya menghapus role operasional di jenjangnya (mempertahankan KASIR/lintas unit), tolak diri sendiri & admin/yayasan', async () => {
    const h = buatHarness();
    await h.svc.setRoles('u-target', { roles: [{ id_role: 'r-tu', id_unit_jenjang: 'u-sd' }] }, ajSd);
    expect(h.log.deleteMany).toEqual({
      where: {
        id_user: 'u-target',
        unit_jenjang: { kode_jenjang: { in: ['SD'] } },
        role: { nama_role: { in: [...ROLE_BOLEH_ADMIN_JENJANG] } },
      },
    });
    expect(h.log.createManyRoles).toEqual({
      data: [{ id_user: 'u-target', id_role: 'r-tu', id_unit_jenjang: 'u-sd' }],
      skipDuplicates: true,
    });
    expect(h.log.lupakan).toEqual(['u-target']);

    await expect(
      buatHarness({ id: 'aj-sd' }).svc.setRoles('aj-sd', { roles: [{ id_role: 'r-guru', id_unit_jenjang: 'u-sd' }] }, ajSd),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      buatHarness({ user_roles: [{ role: { nama_role: 'ADMIN_JENJANG' }, unit_jenjang: { kode_jenjang: 'SD' } }] }).svc.setRoles(
        'u-target',
        { roles: [{ id_role: 'r-guru', id_unit_jenjang: 'u-sd' }] },
        ajSd,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      buatHarness({ user_roles: [{ role: { nama_role: 'YAYASAN' }, unit_jenjang: null }] }).svc.setRoles(
        'u-target',
        { roles: [{ id_role: 'r-guru', id_unit_jenjang: 'u-sd' }] },
        ajSd,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('UserService.resetSandi (T2-05, BUG-035)', () => {
  const sa: AuthUser = { sub: 'sa-1', jenjang: [], roles: [{ role: 'SUPER_ADMIN', jenjang: null }] };
  const aj: AuthUser = { sub: 'aj-1', jenjang: ['SMP'], roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SMP' }] };
  const unit = (k: string) => ({ unit_jenjang: { kode_jenjang: k } });
  const akun = (o: { roles?: [string, string | null][]; akses?: string[] } = {}) => ({
    id: 'u-9', deleted_at: null,
    user_roles: (o.roles ?? [['GURU', 'SMP']]).map(([r, j]) => ({ role: { nama_role: r }, unit_jenjang: j ? { kode_jenjang: j } : null })),
    user_jenjang_access: (o.akses ?? ['SMP']).map(unit),
  });
  const siapkan = (u: ReturnType<typeof akun>, lahir: Date | null = new Date('2007-11-05T00:00:00Z')) => {
    const catat: { update?: unknown; cabut?: boolean; riwayat?: unknown } = {};
    const yayasan = {
      user: { findFirst: async () => u, update: (x: unknown) => { catat.update = x; return x; } },
      refreshToken: { updateMany: (x: unknown) => { catat.cabut = true; return x; } },
      riwayatResetSandi: { create: (x: unknown) => { catat.riwayat = x; return x; } },
      $transaction: async (ops: unknown[]) => ops,
    };
    const manager = { jenjang: () => ({ siswa: { findFirst: async () => null }, guru: { findFirst: async () => (lahir ? { tanggal_lahir: lahir } : null) } }) };
    const password = { hash: async (s: string) => `hash(${s})` };
    return { svc: new UserService({ yayasan } as never, password as never, manager as never), catat };
  };

  it('sandi kembali ke tanggal lahir ddMMyyyy, akun belum aktif, sesi dicabut, riwayat dicatat', async () => {
    const { svc, catat } = siapkan(akun());
    await svc.resetSandi('u-9', { alasan: 'LUPA_SANDI' }, aj);
    expect(catat.update).toEqual({ where: { id: 'u-9' }, data: { password_hash: 'hash(05112007)', activated_at: null } });
    expect(catat.cabut).toBe(true);
    expect(catat.riwayat).toEqual({ data: { id_user_target: 'u-9', id_admin: 'aj-1', alasan: 'LUPA_SANDI', catatan: null } });
  });

  it('diri sendiri 403; LAINNYA tanpa catatan 422', async () => {
    await expect(siapkan(akun()).svc.resetSandi('aj-1', { alasan: 'LUPA_SANDI' }, aj)).rejects.toThrow(/akun sendiri/);
    await expect(siapkan(akun()).svc.resetSandi('u-9', { alasan: 'LAINNYA' }, aj)).rejects.toThrow();
  });

  it('AJ: akun lintas jenjang atau akun admin 403; SA boleh', async () => {
    await expect(siapkan(akun({ akses: ['SMP', 'SMA'] })).svc.resetSandi('u-9', { alasan: 'LUPA_SANDI' }, aj)).rejects.toThrow(/jenjang lain/);
    await expect(siapkan(akun({ roles: [['ADMIN_JENJANG', 'SMP']] })).svc.resetSandi('u-9', { alasan: 'LUPA_SANDI' }, aj)).rejects.toThrow(/Akun admin/);
    await expect(siapkan(akun({ akses: ['SMP', 'SMA'] })).svc.resetSandi('u-9', { alasan: 'LUPA_SANDI' }, sa)).resolves.toBeDefined();
  });

  it('akun orang tua dan akun tanpa tanggal lahir 422', async () => {
    await expect(siapkan(akun({ roles: [['ORANG_TUA', 'SMP']] })).svc.resetSandi('u-9', { alasan: 'LUPA_SANDI' }, aj)).rejects.toThrow(/sandi bersama/);
    await expect(siapkan(akun(), null).svc.resetSandi('u-9', { alasan: 'LUPA_SANDI' }, aj)).rejects.toThrow(/Tanggal lahir/);
  });
});

describe('GET /users?q=: NIS dan NISN siswa (BUG-104)', () => {
  const admin = (jenjang: string | null) => user([{ role: 'ADMIN_JENJANG', jenjang: jenjang as never }]);
  const superAdmin = user([{ role: 'SUPER_ADMIN', jenjang: null }]);

  /** Tabel siswa palsu per jenjang; mencatat jenjang mana yang dibaca dan kondisinya. */
  function layanan(siswaPerJenjang: Record<string, { id_user: string }[]>) {
    const dibaca: { jenjang: string; where: Record<string, unknown> }[] = [];
    let whereUser: Record<string, unknown> = {};
    const manager = {
      jenjang: (j: string) => ({ siswa: { findMany: async (a: { where: Record<string, unknown> }) => { dibaca.push({ jenjang: j, where: a.where }); return siswaPerJenjang[j] ?? []; } } }),
    };
    const yayasan = { user: { findMany: async (a: { where: Record<string, unknown> }) => { whereUser = a.where; return []; }, count: async () => 0 } };
    return { svc: new UserService({ yayasan } as never, {} as never, manager as never), dibaca, ambilWhere: () => whereUser };
  }

  it('miripNomorSiswa: hanya masukan berawalan digit, 3 karakter atau lebih, dengan digit dan pemisah umum', () => {
    expect(miripNomorSiswa('  2026100001 ')).toBe('2026100001');
    expect(miripNomorSiswa('123')).toBe('123');
    expect(miripNomorSiswa('2026-001/A')).toBeNull();
    for (const x of [undefined, '', '12', 'budi', 'b123', '%%%']) expect(miripNomorSiswa(x)).toBeNull();
  });

  it('masukan berupa nomor: siswa dicari menurut NIS dan NISN, id_user-nya digabung ke pencarian user dengan OR', async () => {
    const l = layanan({ SD: [{ id_user: 'u-1' }, { id_user: 'u-1' }, { id_user: 'u-2' }] });
    await l.svc.list({ q: '2026100001' }, superAdmin);
    const sd = l.dibaca.find((d) => d.jenjang === 'SD')!;
    expect(sd.where).toEqual({ deleted_at: null, OR: [{ nis: { contains: '2026100001' } }, { nisn: { contains: '2026100001' } }] });
    const and = (l.ambilWhere().AND as Record<string, unknown>[])[0] as { OR: Record<string, unknown>[] };
    expect(and.OR[0]).toEqual(kondisiCariUser('2026100001'));
    expect(and.OR[1]).toEqual({ id: { in: ['u-1', 'u-2'] } });
  });

  it('SUPER_ADMIN mencari di semua jenjang; ADMIN_JENJANG hanya di jenjangnya; filter jenjang menyempitkan lagi', async () => {
    const semua = layanan({});
    await semua.svc.list({ q: '123456' }, superAdmin);
    expect(semua.dibaca.map((d) => d.jenjang)).toEqual(['SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM', 'DEMO']);
    const sd = layanan({});
    await sd.svc.list({ q: '123456' }, admin('SD'));
    expect(sd.dibaca.map((d) => d.jenjang)).toEqual(['SD']);
    const sempit = layanan({});
    await sempit.svc.list({ q: '123456', jenjang: 'SMP' }, superAdmin);
    expect(sempit.dibaca.map((d) => d.jenjang)).toEqual(['SMP']);
    const luar = layanan({});
    await luar.svc.list({ q: '123456', jenjang: 'SMP' }, admin('SD'));
    expect(luar.dibaca).toEqual([]);
  });

  it('masukan berupa nama atau email tidak menyentuh tabel siswa', async () => {
    const l = layanan({ SD: [{ id_user: 'u-1' }] });
    await l.svc.list({ q: 'budi' }, superAdmin);
    await l.svc.list({ q: 'a@b.id' }, superAdmin);
    expect(l.dibaca).toEqual([]);
  });

  it('nomor tanpa siswa yang cocok: kondisi pencarian tetap kondisi lama (tanpa OR id)', async () => {
    const l = layanan({});
    await l.svc.list({ q: '9999999' }, superAdmin);
    const kondisi = (l.ambilWhere().AND as Record<string, unknown>[])[0];
    expect(kondisi).toEqual(kondisiCariUser('9999999'));
  });
});

describe('Role DEVELOPER dan Bulk Generate (PRM-01 / K-02, PRM-09 / K-03)', () => {
  const sa: AuthUser = { sub: 'sa-1', jenjang: [], roles: [{ role: 'SUPER_ADMIN', jenjang: null }] };
  const dev: AuthUser = { sub: 'dev-1', jenjang: [], roles: [{ role: 'DEVELOPER', jenjang: null }] };

  it('POST /users/bulk-generate hanya mengizinkan DEVELOPER', () => {
    const roles: string[] = Reflect.getMetadata(ROLES, UserController.prototype.bulkGenerate) ?? [];
    expect(roles).toEqual(['DEVELOPER']);
  });

  it('SUPER_ADMIN ditolak memberi role DEVELOPER atau mengubah akun DEVELOPER (403)', async () => {
    const targetBiasa = { id: 'u-1', deleted_at: null, user_roles: [], user_jenjang_access: [] };
    const svc1 = new UserService({
      yayasan: {
        user: { findFirst: async () => targetBiasa },
        role: { findMany: async () => [{ id: 'r-dev', nama_role: 'DEVELOPER' }] },
        unitJenjang: { findMany: async () => [] },
      },
    } as never, {} as never, {} as never);
    await expect(svc1.setRoles('u-1', { roles: [{ id_role: 'r-dev', id_unit_jenjang: null }] }, sa)).rejects.toBeInstanceOf(ForbiddenException);

    const targetDev = {
      id: 'u-dev', deleted_at: null,
      user_roles: [{ role: { nama_role: 'DEVELOPER' }, unit_jenjang: null }],
      user_jenjang_access: [],
    };
    const svc2 = new UserService({ yayasan: { user: { findFirst: async () => targetDev } } } as never, {} as never, {} as never);
    await expect(svc2.update('u-dev', { nama_lengkap: 'Diubah SA' }, sa)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc2.remove('u-dev', sa)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc2.setRoles('u-dev', { roles: [] }, dev)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('bulkGenerate SISWA: mengisi sandi ddMMyyyy bagi akun tanpa sandi, melewati yang sudah punya sandi, melaporkan tanpa tanggal lahir', async () => {
    const updates: unknown[] = [];
    const yayasan = {
      user: {
        findMany: async () => [
          { id: 'u-1', password_hash: null, email: null },
          { id: 'u-2', password_hash: 'sudah-ada', email: 'a@b.id' },
          { id: 'u-3', password_hash: null, email: null },
        ],
        update: async (args: unknown) => { updates.push(args); return args; },
      },
    };
    const manager = {
      jenjang: () => ({
        siswa: {
          findMany: async () => [
            { id: 's-1', id_user: 'u-1', nisn: '0012345678', nama_lengkap: 'Ani', tanggal_lahir: new Date('2015-05-04T00:00:00Z') },
            { id: 's-2', id_user: 'u-2', nisn: '0012345679', nama_lengkap: 'Budi', tanggal_lahir: new Date('2015-01-01T00:00:00Z') },
            { id: 's-3', id_user: 'u-3', nisn: '0012345680', nama_lengkap: 'Citra', tanggal_lahir: null },
          ],
        },
      }),
    };
    const svc = new UserService({ yayasan } as never, { hash: async (s: string) => `hash(${s})` } as never, manager as never);
    const r = await svc.bulkGenerate({ sumber: 'SISWA', jenjang: 'SD' }, dev);
    expect(r.data).toEqual({
      dibuat: 1,
      dilewati: 1,
      tanpa_sandi: [{ id_sumber: 's-3', nama_lengkap: 'Citra', alasan: 'TANPA_TANGGAL_LAHIR' }],
    });
    expect(updates[0]).toEqual({
      where: { id: 'u-1' },
      data: { password_hash: 'hash(04052015)', activated_at: null, is_active: true, email: '0012345678@students.ypbinatarunajaya.sch.id' },
    });
  });

  it('bulkGenerate ORTU: menolak tanpa sandi_bersama (422) dan membuat akun ortu.<nisn> aktif', async () => {
    const dibuatUsers: unknown[] = [];
    const tautanOrtu: unknown[] = [];
    const yayasan = {
      role: { findUnique: async () => ({ id: 'r-ortu' }) },
      unitJenjang: { findUnique: async () => ({ id: 'u-sd' }) },
      user: {
        findFirst: async () => null,
        create: async (args: unknown) => { dibuatUsers.push(args); return { id: 'usr-ortu-1' }; },
      },
    };
    const manager = {
      jenjang: () => ({
        orangTua: {
          findMany: async () => [
            { id: 'o-1', id_user: null, nama_lengkap: 'Ayah Ani', no_hp: '0812345678', siswa_ortu: [{ siswa: { nisn: '0012345678' } }] },
            { id: 'o-2', id_user: 'usr-lama', nama_lengkap: 'Ibu Budi', no_hp: null, siswa_ortu: [{ siswa: { nisn: '0012345679' } }] },
          ],
          update: async (args: unknown) => { tautanOrtu.push(args); return args; },
        },
      }),
    };
    const svc = new UserService({ yayasan } as never, { hash: async (s: string) => `hash(${s})` } as never, manager as never);
    await expect(svc.bulkGenerate({ sumber: 'ORTU', jenjang: 'SD' }, dev)).rejects.toBeInstanceOf(UnprocessableEntityException);
    const r = await svc.bulkGenerate({ sumber: 'ORTU', jenjang: 'SD', sandi_bersama: 'SandiOrtu2026' }, dev);
    expect(r.data).toEqual({ dibuat: 1, dilewati: 1, tanpa_sandi: [] });
    expect(dibuatUsers[0]).toMatchObject({ data: { username: 'ortu.0012345678', password_hash: 'hash(SandiOrtu2026)', is_active: true } });
    expect(tautanOrtu[0]).toEqual({ where: { id: 'o-1' }, data: { id_user: 'usr-ortu-1' } });
  });
});
