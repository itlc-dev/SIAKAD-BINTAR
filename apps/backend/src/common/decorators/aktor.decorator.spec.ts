import { bangunAktor } from './aktor.decorator';

describe('bangunAktor', () => {
  const user = {
    sub: 'u-1',
    jenjang: ['SD' as const, 'SMKTR' as const],
    roles: [
      { role: 'SUPER_ADMIN' as const, jenjang: null },
      { role: 'GURU' as const, jenjang: 'SD' as const },
      { role: 'KASIR' as const, jenjang: 'SMKTR' as const },
    ],
  };

  it('menyaring role ke jenjang aktif ditambah role global', () => {
    expect(bangunAktor(user, 'SD', '10.0.0.1')).toEqual({ id: 'u-1', roles: ['SUPER_ADMIN', 'GURU'], ip: '10.0.0.1' });
  });

  it('tanpa jenjang aktif (route yayasan) hanya role global', () => {
    expect(bangunAktor(user, undefined).roles).toEqual(['SUPER_ADMIN']);
  });
});
