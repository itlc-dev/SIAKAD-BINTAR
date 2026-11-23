import type { CmsUserMe } from '@bintar-cms/types';
import { describe, expect, it } from 'vitest';
import { bolehBuka, temaUntukUser } from './access';

describe('CMS RBAC & Tema Jenjang', () => {
  const opSd: CmsUserMe = {
    id: '1',
    username: 'operator.sd',
    email: 'sd@sekolah.sch.id',
    nama_lengkap: 'Op SD',
    role: 'OPERATOR_JENJANG',
    jenjang_slug: 'sd',
    aktif: true,
  };

  it('memetakan tema aksen khusus untuk OPERATOR_JENJANG dan default Yayasan untuk role lain', () => {
    expect(temaUntukUser(opSd)).toBe('SD');
    expect(temaUntukUser({ ...opSd, role: 'OPERATOR_JENJANG', jenjang_slug: 'smk-tr' })).toBe('SMKTR');
    expect(temaUntukUser({ ...opSd, role: 'SUPER_ADMIN', jenjang_slug: null })).toBeNull();
  });

  it('memeriksa hak akses rute berdasar peran dan status aktif', () => {
    expect(bolehBuka(opSd, ['SUPER_ADMIN', 'OPERATOR_JENJANG'])).toBe(true);
    expect(bolehBuka(opSd, ['SUPER_ADMIN'])).toBe(false);
    expect(bolehBuka({ ...opSd, aktif: false }, ['OPERATOR_JENJANG'])).toBe(false);
  });
});
