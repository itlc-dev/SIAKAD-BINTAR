import type { AuthUser } from '../../common/guards/access';
import { UserService, jenjangKelola, kondisiCariUser, miripNomorSiswa } from './user.service';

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

  it('GET /unit-jenjang: urut JENJANG_LIST (SD, SMP, MTS, SMA, SMKTR, SMKBM), kode tak dikenal di akhir', async () => {
    const unit = (kode: string) => ({ id: `u-${kode}`, kode_jenjang: kode, nama_jenjang: kode, is_active: true });
    const r = await svc({ unitJenjang: { findMany: async () => ['SMKTR', 'XYZ', 'SD', 'SMA', 'MTS', 'SMP'].map(unit) } }).daftarUnitJenjang();
    expect(r.data.map((u) => u.kode_jenjang)).toEqual(['SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'XYZ']);
    expect(r.data[0]).toEqual({ id: 'u-SD', kode_jenjang: 'SD', nama_jenjang: 'SD', is_active: true });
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
    expect(semua.dibaca.map((d) => d.jenjang)).toEqual(['SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM']);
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
