import type { AuthUser } from '../../common/guards/access';
import { UserService, jenjangKelola, kondisiCariUser } from './user.service';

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
