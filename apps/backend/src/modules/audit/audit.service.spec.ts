import { redact } from './audit.service';

describe('redact', () => {
  it('menyembunyikan password, token, dan NIK, termasuk yang bersarang', () => {
    const hasil = redact({ nama: 'Budi', password: 'x', nested: { nik: '123', refresh_token: 'y', aman: 1 }, daftar: [{ NIK: '9' }] });
    expect(hasil).toEqual({
      nama: 'Budi',
      password: '[DISEMBUNYIKAN]',
      nested: { nik: '[DISEMBUNYIKAN]', refresh_token: '[DISEMBUNYIKAN]', aman: 1 },
      daftar: [{ NIK: '[DISEMBUNYIKAN]' }],
    });
  });
});
