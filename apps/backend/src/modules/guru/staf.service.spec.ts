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
const BENDAHARA = { id: 'u-bendahara', roles: ['BENDAHARA'] };
const SUPER = { id: 'u-sa', roles: ['SUPER_ADMIN'] };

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

describe('pastikanBolehMemberiRole (BUG-074 / K-05)', () => {
  it('AJ dan STAF_TU hanya STAF_TU; BENDAHARA hanya KASIR; SUPER_ADMIN semua', () => {
    expect(() => pastikanBolehMemberiRole(TU, 'STAF_TU')).not.toThrow();
    expect(() => pastikanBolehMemberiRole(TU, 'KASIR')).toThrow(ForbiddenException);
    expect(() => pastikanBolehMemberiRole(TU, 'BENDAHARA')).toThrow(ForbiddenException);

    expect(() => pastikanBolehMemberiRole(ADMIN, 'STAF_TU')).not.toThrow();
    expect(() => pastikanBolehMemberiRole(ADMIN, 'KASIR')).toThrow(ForbiddenException);
    expect(() => pastikanBolehMemberiRole(ADMIN, 'BENDAHARA')).toThrow(ForbiddenException);

    expect(() => pastikanBolehMemberiRole(BENDAHARA, 'KASIR')).not.toThrow();
    expect(() => pastikanBolehMemberiRole(BENDAHARA, 'STAF_TU')).toThrow(ForbiddenException);
    expect(() => pastikanBolehMemberiRole(BENDAHARA, 'BENDAHARA')).toThrow(ForbiddenException);

    expect(() => pastikanBolehMemberiRole(SUPER, 'STAF_TU')).not.toThrow();
    expect(() => pastikanBolehMemberiRole(SUPER, 'KASIR')).not.toThrow();
    expect(() => pastikanBolehMemberiRole(SUPER, 'BENDAHARA')).not.toThrow();
  });
});

describe('pastikanBolehMengelola (BUG-074 / K-05)', () => {
  it('AJ/TU hanya kelola STAF_TU; BENDAHARA hanya kelola KASIR; SUPER_ADMIN semua', () => {
    expect(() => pastikanBolehMengelola(TU, 'KASIR')).toThrow(ForbiddenException);
    expect(() => pastikanBolehMengelola(TU, 'BENDAHARA')).toThrow(ForbiddenException);
    expect(() => pastikanBolehMengelola(TU, 'STAF_TU')).not.toThrow();
    expect(() => pastikanBolehMengelola(TU, null)).not.toThrow();

    expect(() => pastikanBolehMengelola(ADMIN, 'STAF_TU')).not.toThrow();
    expect(() => pastikanBolehMengelola(ADMIN, 'KASIR')).toThrow(ForbiddenException);
    expect(() => pastikanBolehMengelola(ADMIN, 'BENDAHARA')).toThrow(ForbiddenException);

    expect(() => pastikanBolehMengelola(BENDAHARA, 'KASIR')).not.toThrow();
    expect(() => pastikanBolehMengelola(BENDAHARA, null)).not.toThrow();
    expect(() => pastikanBolehMengelola(BENDAHARA, 'STAF_TU')).toThrow(ForbiddenException);
    expect(() => pastikanBolehMengelola(BENDAHARA, 'BENDAHARA')).toThrow(ForbiddenException);

    expect(() => pastikanBolehMengelola(SUPER, 'KASIR')).not.toThrow();
    expect(() => pastikanBolehMengelola(SUPER, 'BENDAHARA')).not.toThrow();
  });
});

describe('StafService.create: pemisahan wewenang kasir (BUG-074 / K-05)', () => {
  const dto = { password: 'rahasia123', nama_lengkap: 'Sari', email: 'sari@sekolah.id' };

  it('STAF_TU dan ADMIN_JENJANG membuat KASIR atau BENDAHARA: 403, akun tidak dibuat', async () => {
    const { svc, akun } = buat(null);
    await expect(svc.create({ ...dto, role: 'KASIR' } as never, TU)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.create({ ...dto, role: 'BENDAHARA' } as never, TU)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.create({ ...dto, role: 'KASIR' } as never, ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.create({ ...dto, role: 'BENDAHARA' } as never, ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
    expect(akun.buat.calls).toHaveLength(0);
  });

  it('STAF_TU dan ADMIN_JENJANG tanpa role (bawaan STAF_TU) berhasil', async () => {
    const { svc, akun } = buat(null);
    const r = await svc.create(dto as never, TU);
    expect(akun.buat.calls[0]?.[1]).toEqual(expect.objectContaining({ role: 'STAF_TU', jenjang: 'SD' }));
    expect(r.data.role).toBe('STAF_TU');
    const r2 = await svc.create(dto as never, ADMIN);
    expect(r2.data.role).toBe('STAF_TU');
  });

  it('BENDAHARA boleh membuat KASIR (eksplisit atau bawaan) dan ditolak membuat STAF_TU atau BENDAHARA', async () => {
    const a = buat(null);
    const r1 = await a.svc.create({ ...dto, role: 'KASIR' } as never, BENDAHARA);
    expect(a.akun.buat.calls[0]?.[1]).toEqual(expect.objectContaining({ role: 'KASIR' }));
    expect(r1.data.role).toBe('KASIR');

    const b = buat(null);
    const r2 = await b.svc.create(dto as never, BENDAHARA);
    expect(b.akun.buat.calls[0]?.[1]).toEqual(expect.objectContaining({ role: 'KASIR' }));
    expect(r2.data.role).toBe('KASIR');

    const c = buat(null);
    await expect(c.svc.create({ ...dto, role: 'STAF_TU' } as never, BENDAHARA)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(c.svc.create({ ...dto, role: 'BENDAHARA' } as never, BENDAHARA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(c.akun.buat.calls).toHaveLength(0);
  });

  it('SUPER_ADMIN boleh membuat KASIR dan BENDAHARA', async () => {
    const { svc, akun } = buat(null);
    const r = await svc.create({ ...dto, role: 'BENDAHARA' } as never, SUPER);
    expect(akun.buat.calls[0]?.[1]).toEqual(expect.objectContaining({ role: 'BENDAHARA' }));
    expect(r.data.role).toBe('BENDAHARA');
  });
});

describe('StafService.update: eskalasi dan pemisahan role', () => {
  it('STAF_TU dan ADMIN_JENJANG menaikkan staf menjadi KASIR: 403 dan tidak ada yang ditulis', async () => {
    const { svc, akun, staf } = buat('STAF_TU');
    await expect(svc.update('s-1', { role: 'KASIR' } as never, TU)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.update('s-1', { role: 'KASIR' } as never, ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.update('s-1', { role: 'BENDAHARA' } as never, ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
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

  it('SUPER_ADMIN pun tidak boleh mengganti role record miliknya sendiri, tetapi boleh mengirim role yang sama', async () => {
    const sendiri = baris({ id_user: SUPER.id });
    const { svc, akun } = buat('STAF_TU', sendiri);
    await expect(svc.update('s-1', { role: 'KASIR' } as never, SUPER)).rejects.toThrow('role akun Anda sendiri');
    expect(akun.gantiRole.calls).toHaveLength(0);
    await expect(svc.update('s-1', { role: 'STAF_TU', nama_lengkap: 'Super' } as never, SUPER)).resolves.toBeDefined();
  });

  it('STAF_TU dan ADMIN_JENJANG mengubah staf yang sudah KASIR (tanpa mengganti role): 403', async () => {
    const { svc, akun } = buat('KASIR');
    await expect(svc.update('s-1', { nama_lengkap: 'Baru' } as never, TU)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.update('s-1', { nama_lengkap: 'Baru' } as never, ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
    expect(akun.ubahProfil.calls).toHaveLength(0);
  });

  it('STAF_TU menurunkan KASIR menjadi STAF_TU: 403', async () => {
    const { svc, akun } = buat('KASIR');
    await expect(svc.update('s-1', { role: 'STAF_TU' } as never, TU)).rejects.toBeInstanceOf(ForbiddenException);
    expect(akun.gantiRole.calls).toHaveLength(0);
  });

  it('BENDAHARA mengubah profil KASIR: berhasil; mengubah STAF_TU atau BENDAHARA: 403', async () => {
    const a = buat('KASIR');
    await a.svc.update('s-1', { nama_lengkap: 'Kasir Baru' } as never, BENDAHARA);
    expect(a.akun.ubahProfil.calls).toHaveLength(1);
    const b = buat('STAF_TU');
    await expect(b.svc.update('s-1', { nama_lengkap: 'X' } as never, BENDAHARA)).rejects.toBeInstanceOf(ForbiddenException);
    const c = buat('BENDAHARA');
    await expect(c.svc.update('s-1', { nama_lengkap: 'X' } as never, BENDAHARA)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('SUPER_ADMIN mengganti STAF_TU lain menjadi KASIR: berhasil lewat gantiRole', async () => {
    const { svc, akun } = buat('STAF_TU');
    await svc.update('s-1', { role: 'KASIR' } as never, SUPER);
    expect(akun.gantiRole.calls[0]?.slice(1)).toEqual(['u-staf', 'STAF_TU', 'KASIR', 'SD']);
  });

  it('STAF_TU mengubah profil staf STAF_TU lain: berhasil', async () => {
    const { svc, akun } = buat('STAF_TU');
    await svc.update('s-1', { nama_lengkap: 'Baru', no_hp: '0812' } as never, TU);
    expect(akun.ubahProfil.calls).toHaveLength(1);
    expect(akun.gantiRole.calls).toHaveLength(0);
  });
});

describe('StafService.update: nonaktif dan aktif kembali (BUG-101 & BUG-074)', () => {
  const nonaktif = baris({ is_active: false });

  it('BENDAHARA menonaktifkan kasir: role STAF_TU, KASIR, BENDAHARA dicabut beserta sesinya, dengan jejak atas nama aktor', async () => {
    const { svc, akun } = buat('KASIR');
    const r = await svc.update('s-1', { is_active: false }, BENDAHARA);
    expect(akun.hentikan.calls).toHaveLength(1);
    expect(akun.hentikan.calls[0]?.[1]).toMatchObject({
      aktorId: 'u-bendahara', tabel: 'staf', idProfil: 's-1', idUser: 'u-staf', roles: ['STAF_TU', 'KASIR', 'BENDAHARA'], jenjang: 'SD',
    });
    expect(r.message).toMatch(/^Staf dinonaktifkan/);
  });

  it('STAF_TU dan ADMIN_JENJANG tidak boleh menonaktifkan KASIR: 403 dan tidak ada yang dicabut', async () => {
    const { svc, akun } = buat('KASIR');
    await expect(svc.update('s-1', { is_active: false }, TU)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.update('s-1', { is_active: false }, ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
    expect(akun.hentikan.calls).toHaveLength(0);
  });

  it('staf yang sudah nonaktif dikirimi is_active false lagi: tidak mencabut apa pun lagi', async () => {
    const { svc, akun } = buat(null, nonaktif);
    await svc.update('s-1', { is_active: false }, BENDAHARA);
    expect(akun.hentikan.calls).toHaveLength(0);
  });

  it('BENDAHARA mengaktifkan kembali kasir: role KASIR yang tercatat dipulihkan', async () => {
    const { svc, akun } = buat(null, nonaktif, ['KASIR']);
    const r = await svc.update('s-1', { is_active: true }, BENDAHARA);
    expect(akun.pulihkan.calls[0]).toEqual([expect.anything(), 'u-staf', ['KASIR'], 'SD', false]);
    expect(r.message).toMatch(/^Staf diaktifkan kembali/);
  });

  it('BENDAHARA mencoba mengaktifkan mantan STAF_TU atau BENDAHARA: 403 (tidak mengonversi menjadi KASIR)', async () => {
    const a = buat(null, nonaktif, ['STAF_TU']);
    await expect(a.svc.update('s-1', { is_active: true }, BENDAHARA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(a.akun.pulihkan.calls).toHaveLength(0);
    const b = buat(null, nonaktif, ['BENDAHARA']);
    await expect(b.svc.update('s-1', { is_active: true }, BENDAHARA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(b.akun.pulihkan.calls).toHaveLength(0);
  });

  it('STAF_TU dan ADMIN_JENJANG mengaktifkan kembali mantan kasir: hanya STAF_TU yang dipulihkan, KASIR tidak (bukan jalan eskalasi)', async () => {
    const a = buat(null, nonaktif, ['KASIR']);
    const r1 = await a.svc.update('s-1', { is_active: true }, TU);
    expect(a.akun.pulihkan.calls[0]).toEqual([expect.anything(), 'u-staf', ['STAF_TU'], 'SD', false]);
    expect(r1.message).toContain('KASIR tidak dipulihkan');

    const b = buat(null, nonaktif, ['KASIR']);
    const r2 = await b.svc.update('s-1', { is_active: true }, ADMIN);
    expect(b.akun.pulihkan.calls[0]).toEqual([expect.anything(), 'u-staf', ['STAF_TU'], 'SD', false]);
    expect(r2.message).toContain('KASIR tidak dipulihkan');
  });

  it('tanpa jejak (dinonaktifkan sebelum perbaikan ini): STAF_TU untuk AJ/TU dan KASIR untuk BENDAHARA', async () => {
    const a = buat(null, nonaktif, []);
    await a.svc.update('s-1', { is_active: true }, ADMIN);
    expect(a.akun.pulihkan.calls[0]).toEqual([expect.anything(), 'u-staf', ['STAF_TU'], 'SD', false]);

    const b = buat(null, nonaktif, []);
    await b.svc.update('s-1', { is_active: true }, BENDAHARA);
    expect(b.akun.pulihkan.calls[0]).toEqual([expect.anything(), 'u-staf', ['KASIR'], 'SD', false]);
  });

  it('role eksplisit di permintaan yang sama didahulukan: tidak ada pemulihan otomatis', async () => {
    const { svc, akun } = buat(null, nonaktif, ['KASIR']);
    await svc.update('s-1', { is_active: true, role: 'BENDAHARA' } as never, SUPER);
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
    await svc.update('s-1', { is_active: true, role: 'BENDAHARA' } as never, SUPER);
    expect(akun.pulihkan.calls[0]).toEqual([expect.anything(), 'u-staf', [], 'SD', true]);
  });

  it('BENDAHARA mengaktifkan kembali kasir yang akunnya ikut dinonaktifkan: role dan akun dipulihkan sekaligus', async () => {
    const { svc, akun } = buat(null, nonaktif, ['KASIR'], true);
    await svc.update('s-1', { is_active: true }, BENDAHARA);
    expect(akun.pulihkan.calls[0]).toEqual([expect.anything(), 'u-staf', ['KASIR'], 'SD', true]);
  });

  it('mengubah profil tanpa menyentuh is_active: tidak ada pencabutan maupun pemulihan', async () => {
    const { svc, akun } = buat('STAF_TU');
    await svc.update('s-1', { jabatan: 'Staf Tata Usaha' } as never, TU);
    expect(akun.hentikan.calls).toHaveLength(0);
    expect(akun.pulihkan.calls).toHaveLength(0);
  });
});

describe('StafService.remove: staf keuangan (BUG-074 / K-05)', () => {
  it('STAF_TU dan ADMIN_JENJANG menghapus KASIR atau BENDAHARA: 403, akun tidak dicabut', async () => {
    const a = buat('KASIR');
    await expect(a.svc.remove('s-1', TU)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(a.svc.remove('s-1', ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
    expect(a.staf.update.calls).toHaveLength(0);
    expect(a.akun.cabut.calls).toHaveLength(0);

    const b = buat('BENDAHARA');
    await expect(b.svc.remove('s-1', ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(b.svc.remove('s-1', BENDAHARA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(b.akun.cabut.calls).toHaveLength(0);
  });

  it('BENDAHARA tidak boleh menghapus STAF_TU: 403', async () => {
    const { svc, akun } = buat('STAF_TU');
    await expect(svc.remove('s-1', BENDAHARA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(akun.cabut.calls).toHaveLength(0);
  });

  it('STAF_TU menghapus STAF_TU, BENDAHARA menghapus KASIR, dan SUPER_ADMIN menghapus BENDAHARA: berhasil', async () => {
    const a = buat('STAF_TU');
    await a.svc.remove('s-1', TU);
    expect(a.akun.cabut.calls).toHaveLength(1);
    const b = buat('KASIR');
    await b.svc.remove('s-1', BENDAHARA);
    expect(b.akun.cabut.calls).toHaveLength(1);
    const c = buat('BENDAHARA');
    await c.svc.remove('s-1', SUPER);
    expect(c.akun.cabut.calls).toHaveLength(1);
  });
});
