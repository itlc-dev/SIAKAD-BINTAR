import { ForbiddenException } from '@nestjs/common';
import { StafService, pastikanBolehMemberiRole, pastikanBolehMengelola } from './staf.service';

// Baris tabel dan transaksi palsu: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const tgl = new Date('2026-11-04T00:00:00.000Z');
const baris = (o: Baris = {}) => ({
  id: 's-1', id_user: 'u-staf', nip: null, nama_lengkap: 'Sari', jabatan: null, bagian: null, status_kepegawaian: null,
  no_hp: null, is_active: true, deleted_at: null, created_at: tgl, updated_at: tgl, ...o,
});

/** Pengganti jest.fn (jest global tidak ada pada mode ESM): fungsi async yang mencatat argumennya. */
function spy<T>(hasil: T) {
  const calls: unknown[][] = [];
  const fn = async (...args: unknown[]) => { calls.push(args); return hasil; };
  return Object.assign(fn, { calls });
}

const TU = { id: 'u-tu', roles: ['STAF_TU'] };
const ADMIN = { id: 'u-admin', roles: ['ADMIN_JENJANG'] };

/** `roleSekarang` = role staf yang tercatat di schema_yayasan untuk record target (null = tidak ada). */
function buat(roleSekarang: string | null, lama: Baris = baris(), tercatat: string[] = [], akunNonaktif = false) {
  const akun = {
    hash: spy('hash'),
    buat: spy(({ id_user: 'u-baru', username: 'sari' })),
    ubahProfil: spy(undefined),
    gantiRole: spy(undefined),
    beriRole: spy(undefined),
    cabut: spy(undefined),
    hentikan: spy({ roles: ['KASIR'], akunDinonaktifkan: true }),
    jejakNonaktif: spy({ roles: tercatat, akunDinonaktifkan: akunNonaktif }),
    pulihkan: spy(undefined),
  };
  const staf = {
    create: spy(baris({ id_user: 'u-baru' })),
    findFirst: spy(lama),
    update: spy(lama),
  };
  const tx = { staf, $queryRaw: spy((roleSekarang ? [{ nama_role: roleSekarang }] : [])) };
  const tenant = {
    jenjang: 'SD',
    db: { staf },
    transaksi: async (_aktor: unknown, fn: (t: unknown) => unknown) => fn(tx),
    yayasan: { user: { findMany: async () => [] }, userRole: { findMany: async () => [] } },
  };
  return { svc: new StafService(tenant as never, akun as never), akun, staf };
}

describe('pastikanBolehMemberiRole', () => {
  it('STAF_TU hanya boleh memberi STAF_TU; admin jenjang dan super admin boleh semuanya', () => {
    expect(() => pastikanBolehMemberiRole(TU, 'STAF_TU')).not.toThrow();
    expect(() => pastikanBolehMemberiRole(TU, 'KASIR')).toThrow(ForbiddenException);
    expect(() => pastikanBolehMemberiRole(TU, 'BENDAHARA')).toThrow(ForbiddenException);
    expect(() => pastikanBolehMemberiRole(ADMIN, 'KASIR')).not.toThrow();
    expect(() => pastikanBolehMemberiRole({ id: 'u-sa', roles: ['SUPER_ADMIN'] }, 'BENDAHARA')).not.toThrow();
  });
});

describe('pastikanBolehMengelola', () => {
  it('STAF_TU tidak boleh mengelola staf berperan KASIR atau BENDAHARA', () => {
    expect(() => pastikanBolehMengelola(TU, 'KASIR')).toThrow(ForbiddenException);
    expect(() => pastikanBolehMengelola(TU, 'BENDAHARA')).toThrow(ForbiddenException);
    expect(() => pastikanBolehMengelola(TU, 'STAF_TU')).not.toThrow();
    expect(() => pastikanBolehMengelola(TU, null)).not.toThrow();
    expect(() => pastikanBolehMengelola(ADMIN, 'KASIR')).not.toThrow();
  });
});

describe('StafService.create: eskalasi role', () => {
  const dto = { password: 'rahasia123', nama_lengkap: 'Sari', email: 'sari@sekolah.id' };

  it('STAF_TU membuat akun KASIR atau BENDAHARA: 403, akun tidak dibuat', async () => {
    const { svc, akun } = buat(null);
    await expect(svc.create({ ...dto, role: 'KASIR' } as never, TU)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.create({ ...dto, role: 'BENDAHARA' } as never, TU)).rejects.toBeInstanceOf(ForbiddenException);
    expect(akun.buat.calls).toHaveLength(0);
  });

  it('STAF_TU tanpa role (bawaan STAF_TU) berhasil', async () => {
    const { svc, akun } = buat(null);
    const r = await svc.create(dto as never, TU);
    expect(akun.buat.calls[0]?.[1]).toEqual(expect.objectContaining({ role: 'STAF_TU', jenjang: 'SD' }));
    expect(r.data.role).toBe('STAF_TU');
  });

  it('ADMIN_JENJANG boleh membuat KASIR', async () => {
    const { svc, akun } = buat(null);
    const r = await svc.create({ ...dto, role: 'KASIR' } as never, ADMIN);
    expect(akun.buat.calls[0]?.[1]).toEqual(expect.objectContaining({ role: 'KASIR' }));
    expect(r.data.role).toBe('KASIR');
  });
});

describe('StafService.update: eskalasi role', () => {
  it('STAF_TU menaikkan staf lain menjadi KASIR: 403 dan tidak ada yang ditulis', async () => {
    const { svc, akun, staf } = buat('STAF_TU');
    await expect(svc.update('s-1', { role: 'KASIR' } as never, TU)).rejects.toBeInstanceOf(ForbiddenException);
    expect(akun.ubahProfil.calls).toHaveLength(0);
    expect(akun.gantiRole.calls).toHaveLength(0);
    expect(akun.beriRole.calls).toHaveLength(0);
    expect(staf.update.calls).toHaveLength(0);
  });

  it('STAF_TU menaikkan record miliknya sendiri menjadi BENDAHARA: 403', async () => {
    const { svc, akun } = buat('STAF_TU', baris({ id_user: TU.id }));
    await expect(svc.update('s-1', { role: 'BENDAHARA' } as never, TU)).rejects.toBeInstanceOf(ForbiddenException);
    expect(akun.gantiRole.calls).toHaveLength(0);
  });

  it('admin pun tidak boleh mengganti role record miliknya sendiri, tetapi boleh mengirim role yang sama', async () => {
    const sendiri = baris({ id_user: ADMIN.id });
    const { svc, akun } = buat('STAF_TU', sendiri);
    await expect(svc.update('s-1', { role: 'KASIR' } as never, ADMIN)).rejects.toThrow('role akun Anda sendiri');
    expect(akun.gantiRole.calls).toHaveLength(0);
    await expect(svc.update('s-1', { role: 'STAF_TU', nama_lengkap: 'Admin' } as never, ADMIN)).resolves.toBeDefined();
  });

  it('STAF_TU mengubah staf yang sudah KASIR (tanpa mengganti role): 403', async () => {
    const { svc, akun } = buat('KASIR');
    await expect(svc.update('s-1', { nama_lengkap: 'Baru' } as never, TU)).rejects.toBeInstanceOf(ForbiddenException);
    expect(akun.ubahProfil.calls).toHaveLength(0);
  });

  it('STAF_TU menurunkan KASIR menjadi STAF_TU: 403 (hanya admin yang mengubah staf keuangan)', async () => {
    const { svc, akun } = buat('KASIR');
    await expect(svc.update('s-1', { role: 'STAF_TU' } as never, TU)).rejects.toBeInstanceOf(ForbiddenException);
    expect(akun.gantiRole.calls).toHaveLength(0);
  });

  it('ADMIN_JENJANG mengganti STAF_TU lain menjadi KASIR: berhasil lewat gantiRole', async () => {
    const { svc, akun } = buat('STAF_TU');
    await svc.update('s-1', { role: 'KASIR' } as never, ADMIN);
    expect(akun.gantiRole.calls[0]?.slice(1)).toEqual(['u-staf', 'STAF_TU', 'KASIR', 'SD']);
  });

  it('STAF_TU mengubah profil staf STAF_TU lain: berhasil', async () => {
    const { svc, akun } = buat('STAF_TU');
    await svc.update('s-1', { nama_lengkap: 'Baru', no_hp: '0812' } as never, TU);
    expect(akun.ubahProfil.calls).toHaveLength(1);
    expect(akun.gantiRole.calls).toHaveLength(0);
  });
});

describe('StafService.update: nonaktif dan aktif kembali (BUG-101)', () => {
  const nonaktif = baris({ is_active: false });

  it('menonaktifkan kasir: role STAF_TU, KASIR, BENDAHARA dicabut beserta sesinya, dengan jejak atas nama aktor', async () => {
    const { svc, akun } = buat('KASIR');
    const r = await svc.update('s-1', { is_active: false }, ADMIN);
    expect(akun.hentikan.calls).toHaveLength(1);
    expect(akun.hentikan.calls[0]?.[1]).toMatchObject({
      aktorId: 'u-admin', tabel: 'staf', idProfil: 's-1', idUser: 'u-staf', roles: ['STAF_TU', 'KASIR', 'BENDAHARA'], jenjang: 'SD',
    });
    expect(r.message).toMatch(/^Staf dinonaktifkan/);
  });

  it('STAF_TU tidak boleh menonaktifkan KASIR: 403 dan tidak ada yang dicabut (aturan lama tetap berlaku)', async () => {
    const { svc, akun } = buat('KASIR');
    await expect(svc.update('s-1', { is_active: false }, TU)).rejects.toBeInstanceOf(ForbiddenException);
    expect(akun.hentikan.calls).toHaveLength(0);
  });

  it('staf yang sudah nonaktif dikirimi is_active false lagi: tidak mencabut apa pun lagi', async () => {
    const { svc, akun } = buat(null, nonaktif);
    await svc.update('s-1', { is_active: false }, ADMIN);
    expect(akun.hentikan.calls).toHaveLength(0);
  });

  it('admin mengaktifkan kembali kasir: role KASIR yang tercatat dipulihkan', async () => {
    const { svc, akun } = buat(null, nonaktif, ['KASIR']);
    const r = await svc.update('s-1', { is_active: true }, ADMIN);
    expect(akun.pulihkan.calls[0]).toEqual([expect.anything(), 'u-staf', ['KASIR'], 'SD', false]);
    expect(r.message).toMatch(/^Staf diaktifkan kembali/);
  });

  it('STAF_TU mengaktifkan kembali mantan kasir: hanya STAF_TU yang dipulihkan, KASIR tidak (bukan jalan eskalasi)', async () => {
    const { svc, akun } = buat(null, nonaktif, ['KASIR']);
    const r = await svc.update('s-1', { is_active: true }, TU);
    expect(akun.pulihkan.calls[0]).toEqual([expect.anything(), 'u-staf', ['STAF_TU'], 'SD', false]);
    expect(r.message).toContain('KASIR tidak dipulihkan');
  });

  it('tanpa jejak (dinonaktifkan sebelum perbaikan ini): STAF_TU sebagai cadangan, role lain diberikan admin lewat role', async () => {
    const { svc, akun } = buat(null, nonaktif, []);
    await svc.update('s-1', { is_active: true }, ADMIN);
    expect(akun.pulihkan.calls[0]).toEqual([expect.anything(), 'u-staf', ['STAF_TU'], 'SD', false]);
  });

  it('role eksplisit di permintaan yang sama didahulukan: tidak ada pemulihan otomatis', async () => {
    const { svc, akun } = buat(null, nonaktif, ['KASIR']);
    await svc.update('s-1', { is_active: true, role: 'BENDAHARA' } as never, ADMIN);
    expect(akun.pulihkan.calls.every((c) => (c[2] as string[]).length === 0)).toBe(true);
    expect(akun.beriRole.calls[0]?.slice(1)).toEqual(['u-staf', 'BENDAHARA', 'SD']);
  });

  it('staf yang masih punya role (dinonaktifkan lewat jalur lama) tidak diberi role ganda saat diaktifkan', async () => {
    const { svc, akun } = buat('STAF_TU', nonaktif, ['KASIR']);
    await svc.update('s-1', { is_active: true }, ADMIN);
    expect(akun.pulihkan.calls.every((c) => (c[2] as string[]).length === 0)).toBe(true);
  });

  it('akun yang ikut dinonaktifkan diaktifkan kembali walau role diberikan lewat permintaan yang sama', async () => {
    const { svc, akun } = buat(null, nonaktif, ['KASIR'], true);
    await svc.update('s-1', { is_active: true, role: 'BENDAHARA' } as never, ADMIN);
    expect(akun.pulihkan.calls[0]).toEqual([expect.anything(), 'u-staf', [], 'SD', true]);
  });

  it('admin mengaktifkan kembali kasir yang akunnya ikut dinonaktifkan: role dan akun dipulihkan sekaligus', async () => {
    const { svc, akun } = buat(null, nonaktif, ['KASIR'], true);
    await svc.update('s-1', { is_active: true }, ADMIN);
    expect(akun.pulihkan.calls[0]).toEqual([expect.anything(), 'u-staf', ['KASIR'], 'SD', true]);
  });

  it('mengubah profil tanpa menyentuh is_active: tidak ada pencabutan maupun pemulihan', async () => {
    const { svc, akun } = buat('STAF_TU');
    await svc.update('s-1', { jabatan: 'Staf Tata Usaha' } as never, TU);
    expect(akun.hentikan.calls).toHaveLength(0);
    expect(akun.pulihkan.calls).toHaveLength(0);
  });
});

describe('StafService.remove: staf keuangan', () => {
  it('STAF_TU menghapus KASIR: 403, akun tidak dicabut', async () => {
    const { svc, akun, staf } = buat('KASIR');
    await expect(svc.remove('s-1', TU)).rejects.toBeInstanceOf(ForbiddenException);
    expect(staf.update.calls).toHaveLength(0);
    expect(akun.cabut.calls).toHaveLength(0);
  });

  it('STAF_TU menghapus STAF_TU dan admin menghapus KASIR: berhasil', async () => {
    const a = buat('STAF_TU');
    await a.svc.remove('s-1', TU);
    expect(a.akun.cabut.calls).toHaveLength(1);
    const b = buat('KASIR');
    await b.svc.remove('s-1', ADMIN);
    expect(b.akun.cabut.calls).toHaveLength(1);
  });
});
