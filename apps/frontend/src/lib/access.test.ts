import type { AuthMe } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { bolehBuka, bolehBukaLintasJenjang, hasRole, roleDiJenjang } from './access';

const user = (roles: AuthMe['roles']): Pick<AuthMe, 'roles'> => ({ roles });

describe('hasRole', () => {
  it('role per jenjang hanya berlaku di jenjang itu', () => {
    const me = user([{ role: 'GURU', jenjang: 'SD' }]);
    expect(hasRole(me, ['GURU'], 'SD')).toBe(true);
    expect(hasRole(me, ['GURU'], 'SMP')).toBe(false);
  });

  it('role global (jenjang null) berlaku di semua jenjang', () => {
    const me = user([{ role: 'ADMIN_JENJANG', jenjang: null }]);
    expect(hasRole(me, ['ADMIN_JENJANG'], 'SMKBM')).toBe(true);
    expect(hasRole(me, ['ADMIN_JENJANG'], null)).toBe(true);
  });

  it('role yang tidak diminta ditolak', () => {
    expect(hasRole(user([{ role: 'GURU', jenjang: 'SD' }]), ['STAF_TU'], 'SD')).toBe(false);
  });
});

describe('roleDiJenjang (BUG-019)', () => {
  const roles: AuthMe['roles'] = [
    { role: 'ADMIN_JENJANG', jenjang: 'SMP' },
    { role: 'GURU', jenjang: 'SD' },
    { role: 'SUPER_ADMIN', jenjang: null },
  ];
  it('hanya role jenjang aktif dan role global', () => {
    expect(roleDiJenjang(roles, 'SD').map((r) => r.role)).toEqual(['GURU', 'SUPER_ADMIN']);
    expect(roleDiJenjang(roles, 'SMP').map((r) => r.role)).toEqual(['ADMIN_JENJANG', 'SUPER_ADMIN']);
  });
  it('host yayasan (jenjang null) hanya melihat role global', () => {
    expect(roleDiJenjang(roles, null).map((r) => r.role)).toEqual(['SUPER_ADMIN']);
  });
});

describe('bolehBuka (meniru RolesGuard)', () => {
  it('SUPER_ADMIN lolos route berole, tetapi route tanpa roles tetap ditolak', () => {
    const sa = user([{ role: 'SUPER_ADMIN', jenjang: null }]);
    expect(bolehBuka(sa, ['ADMIN_JENJANG'], 'SD')).toBe(true);
    expect(bolehBuka(sa, [], 'SD')).toBe(false);
    expect(bolehBuka(sa, undefined, 'SD')).toBe(false);
  });

  it('fail-closed: route tanpa roles ditolak untuk user biasa', () => {
    expect(bolehBuka(user([{ role: 'ADMIN_JENJANG', jenjang: 'SD' }]), undefined, 'SD')).toBe(false);
  });

  it('role yang tercantum lolos, selain itu ditolak', () => {
    const tu = user([{ role: 'STAF_TU', jenjang: 'SD' }]);
    expect(bolehBuka(tu, ['ADMIN_JENJANG', 'STAF_TU'], 'SD')).toBe(true);
    expect(bolehBuka(tu, ['ADMIN_JENJANG'], 'SD')).toBe(false);
  });

  it('PRM-01 / PRM-09: DEVELOPER terblokir dari route uang/nilai, route khusus DEVELOPER menolak SUPER_ADMIN', () => {
    const dev = user([{ role: 'DEVELOPER', jenjang: null }]);
    const sa = user([{ role: 'SUPER_ADMIN', jenjang: null }]);
    expect(bolehBuka(dev, ['KASIR'], 'SD')).toBe(false);
    expect(bolehBuka(dev, ['GURU'], 'SD')).toBe(false);
    expect(bolehBuka(dev, ['DEVELOPER', 'SUPER_ADMIN'], null)).toBe(true);
    expect(bolehBuka(dev, ['DEVELOPER'], null)).toBe(true);
    expect(bolehBuka(sa, ['DEVELOPER'], null)).toBe(false);
  });
});

describe('bolehBukaLintasJenjang (Perpustakaan Yayasan, host tanpa jenjang)', () => {
  it('peran di unit mana pun cukup, tidak harus peran global', () => {
    const siswa = user([{ role: 'SISWA', jenjang: 'SMA' }]);
    expect(bolehBukaLintasJenjang(siswa, ['SISWA', 'GURU'])).toBe(true);
    expect(bolehBuka(siswa, ['SISWA'], null)).toBe(false); // host yayasan biasa tetap menolak peran per jenjang
  });

  it('peran yang tidak diminta ditolak, SUPER_ADMIN selalu lolos, daftar kosong ditolak', () => {
    expect(bolehBukaLintasJenjang(user([{ role: 'GURU', jenjang: 'SD' }]), ['PUSTAKAWAN'])).toBe(false);
    expect(bolehBukaLintasJenjang(user([{ role: 'SUPER_ADMIN', jenjang: null }]), ['PUSTAKAWAN'])).toBe(true);
    expect(bolehBukaLintasJenjang(user([{ role: 'SUPER_ADMIN', jenjang: null }]), [])).toBe(false);
    expect(bolehBukaLintasJenjang(user([{ role: 'PUSTAKAWAN', jenjang: null }]), undefined)).toBe(false);
  });
});
