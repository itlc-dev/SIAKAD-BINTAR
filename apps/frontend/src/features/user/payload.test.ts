import type { RoleRef, UnitJenjangRingkas } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { adaGlobalBukanSuperAdmin, barisAwal, bodyBuatUser, bodyRoles, bodyUbahUser, periksaUser } from './payload';

const ROLE: RoleRef[] = [
  { id: 'r-sa', nama_role: 'SUPER_ADMIN', deskripsi: null, level_hierarki: 100 },
  { id: 'r-yay', nama_role: 'YAYASAN', deskripsi: null, level_hierarki: 95 },
  { id: 'r-pus', nama_role: 'PUSTAKAWAN', deskripsi: null, level_hierarki: 50 },
  { id: 'r-guru', nama_role: 'GURU', deskripsi: null, level_hierarki: 10 },
];
const UNIT: UnitJenjangRingkas[] = [
  { id: 'u-sd', kode_jenjang: 'SD', nama_jenjang: 'SD', is_active: true },
  { id: 'u-smp', kode_jenjang: 'SMP', nama_jenjang: 'SMP', is_active: true },
];
const FORM = { username: 'budi.s', nama_lengkap: ' Budi ', email: '', no_hp: '', password: 'rahasia123' };

describe('bodyBuatUser (BUG-006)', () => {
  it('mengirim username dan password (wajib di CreateUserDto), field kosong dihilangkan', () => {
    const b = bodyBuatUser(FORM);
    expect(b).toMatchObject({ username: 'budi.s', nama_lengkap: 'Budi', password: 'rahasia123' });
    expect(b.email).toBeUndefined();
    expect(Object.keys(b).every((k) => ['username', 'nama_lengkap', 'email', 'no_hp', 'password'].includes(k))).toBe(true);
  });

  it('menyertakan roles awal ketika diberikan pada bodyBuatUser', () => {
    const b = bodyBuatUser(FORM, [{ id_role: 'r-guru', id_unit_jenjang: 'u-sd' }, { id_role: 'r-yay', id_unit_jenjang: '' }]);
    expect(b.roles).toEqual([
      { id_role: 'r-guru', id_unit_jenjang: 'u-sd' },
      { id_role: 'r-yay', id_unit_jenjang: null },
    ]);
  });

  it('PATCH tidak membawa username dan password', () => {
    const b = bodyUbahUser(FORM);
    expect(b).not.toHaveProperty('username');
    expect(b).not.toHaveProperty('password');
  });
});

describe('periksaUser (BUG-006)', () => {
  it('lolos untuk isian sah', () => {
    expect(periksaUser(FORM, 'tambah')).toEqual([]);
  });
  it('menolak username berpola salah dan sandi di luar 8-72 karakter saat tambah', () => {
    expect(periksaUser({ ...FORM, username: 'Budi S' }, 'tambah').map((g) => g.field)).toEqual(['username']);
    expect(periksaUser({ ...FORM, username: '' }, 'tambah').map((g) => g.field)).toEqual(['username']);
    expect(periksaUser({ ...FORM, password: '1234567' }, 'tambah').map((g) => g.field)).toEqual(['password']);
    expect(periksaUser({ ...FORM, password: 'x'.repeat(73) }, 'tambah').map((g) => g.field)).toEqual(['password']);
  });
  it('mode ubah tidak memeriksa username dan sandi', () => {
    expect(periksaUser({ ...FORM, username: '', password: '' }, 'ubah')).toEqual([]);
  });
});

describe('Kelola role (BUG-006)', () => {
  it('barisAwal memetakan nama role dan kode jenjang ke UUID, global menjadi kosong', () => {
    const { baris, hilang } = barisAwal([{ role: 'GURU', jenjang: 'SD' }, { role: 'SUPER_ADMIN', jenjang: null }], ROLE, UNIT);
    expect(baris).toEqual([{ id_role: 'r-guru', id_unit_jenjang: 'u-sd' }, { id_role: 'r-sa', id_unit_jenjang: '' }]);
    expect(hilang).toBe(0);
  });

  it('role atau jenjang yang tidak ada di referensi dicatat sebagai hilang, bukan dibuang diam-diam', () => {
    const { baris, hilang } = barisAwal([{ role: 'KASIR', jenjang: 'SD' }, { role: 'GURU', jenjang: 'SMKBM' }, { role: 'GURU', jenjang: 'SMP' }], ROLE, UNIT);
    expect(baris).toEqual([{ id_role: 'r-guru', id_unit_jenjang: 'u-smp' }]);
    expect(hilang).toBe(2);
  });

  it('bodyRoles mengirim { id_role, id_unit_jenjang } dan null untuk role global', () => {
    expect(bodyRoles([{ id_role: 'r-guru', id_unit_jenjang: 'u-sd' }, { id_role: 'r-sa', id_unit_jenjang: '' }])).toEqual({
      roles: [{ id_role: 'r-guru', id_unit_jenjang: 'u-sd' }, { id_role: 'r-sa', id_unit_jenjang: null }],
    });
  });

  it('peringatan hanya untuk role global selain SUPER_ADMIN, YAYASAN, dan PUSTAKAWAN', () => {
    expect(adaGlobalBukanSuperAdmin([{ id_role: 'r-sa', id_unit_jenjang: '' }], ROLE)).toBe(false);
    expect(adaGlobalBukanSuperAdmin([{ id_role: 'r-yay', id_unit_jenjang: '' }], ROLE)).toBe(false);
    expect(adaGlobalBukanSuperAdmin([{ id_role: 'r-pus', id_unit_jenjang: '' }], ROLE)).toBe(false);
    expect(adaGlobalBukanSuperAdmin([{ id_role: 'r-guru', id_unit_jenjang: '' }], ROLE)).toBe(true);
    expect(adaGlobalBukanSuperAdmin([{ id_role: 'r-guru', id_unit_jenjang: 'u-sd' }], ROLE)).toBe(false);
  });
});

describe('ubah user: email dan No HP yang dikosongkan dikirim null (BUG-036), No HP minimal 6 digit (BUG-038)', () => {
  it('bodyUbahUser', () => {
    expect(bodyUbahUser({ ...FORM, email: '', no_hp: '' })).toEqual({ nama_lengkap: 'Budi', email: null, no_hp: null });
  });
  it('periksaUser menolak No HP tanpa digit di kedua mode', () => {
    expect(periksaUser({ ...FORM, no_hp: '------' }, 'ubah').map((g) => g.field)).toEqual(['no_hp']);
    expect(periksaUser({ ...FORM, no_hp: '------' }, 'tambah').map((g) => g.field)).toContain('no_hp');
  });
});

describe('reset sandi (T2-09, BUG-035)', () => {
  it('periksaReset: alasan wajib; LAINNYA wajib catatan', async () => {
    const { periksaReset } = await import('./payload');
    expect(periksaReset('', '')).toMatch(/alasan/);
    expect(periksaReset('LAINNYA', '  ')).toMatch(/Catatan wajib/);
    expect(periksaReset('LUPA_SANDI', '')).toBeNull();
  });
  it('bodyReset: catatan kosong tidak dikirim', async () => {
    const { bodyReset } = await import('./payload');
    expect(bodyReset('LUPA_SANDI', ' ')).toEqual({ alasan: 'LUPA_SANDI' });
    expect(bodyReset('LAINNYA', ' pindah HP ')).toEqual({ alasan: 'LAINNYA', catatan: 'pindah HP' });
  });
});
