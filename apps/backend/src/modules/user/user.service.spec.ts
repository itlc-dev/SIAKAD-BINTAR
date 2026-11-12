import type { AuthUser } from '../../common/guards/access';
import { UserService, jenjangKelola, kondisiCariUser } from './user.service';

const user = (roles: AuthUser['roles']): AuthUser => ({ sub: 'u', jenjang: [], roles });

describe('jenjangKelola (batas ADMIN_JENJANG)', () => {
  it('SUPER_ADMIN global = semua jenjang (null)', () => {
    expect(jenjangKelola(user([{ role: 'SUPER_ADMIN', jenjang: null }]))).toBeNull();
  });
  it('ADMIN_JENJANG hanya jenjang yang dipegangnya', () => {
    expect(jenjangKelola(user([{ role: 'ADMIN_JENJANG', jenjang: 'SD' }, { role: 'ADMIN_JENJANG', jenjang: 'SMK' }]))).toEqual(['SD', 'SMK']);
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
  const svc = (yayasan: Record<string, unknown>) => new UserService({ yayasan } as never, {} as never);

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

  it('GET /unit-jenjang: urut JENJANG_LIST (SD, SMP, MTS, SMA, SMK), kode tak dikenal di akhir', async () => {
    const unit = (kode: string) => ({ id: `u-${kode}`, kode_jenjang: kode, nama_jenjang: kode, is_active: true });
    const r = await svc({ unitJenjang: { findMany: async () => ['SMK', 'XYZ', 'SD', 'SMA', 'MTS', 'SMP'].map(unit) } }).daftarUnitJenjang();
    expect(r.data.map((u) => u.kode_jenjang)).toEqual(['SD', 'SMP', 'MTS', 'SMA', 'SMK', 'XYZ']);
    expect(r.data[0]).toEqual({ id: 'u-SD', kode_jenjang: 'SD', nama_jenjang: 'SD', is_active: true });
  });
});
