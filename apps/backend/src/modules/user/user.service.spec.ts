import type { AuthUser } from '../../common/guards/access';
import { jenjangKelola } from './user.service';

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
