import { ServiceUnavailableException } from '@nestjs/common';
import { kunciNik, samarkanNik } from './nik';

describe('Helper NIK (F3-10)', () => {
  it('kunciNik menolak dengan 503 bila salah satu atau kedua env kosong', () => {
    expect(() => kunciNik({})).toThrow(ServiceUnavailableException);
    expect(() => kunciNik({ NIK_ENCRYPTION_KEY: 'abc', NIK_HMAC_KEY: '   ' })).toThrow(ServiceUnavailableException);
    expect(kunciNik({ NIK_ENCRYPTION_KEY: ' enc ', NIK_HMAC_KEY: ' hmac ' })).toEqual({ enkripsi: 'enc', hmac: 'hmac' });
  });

  it('samarkanNik hanya menampilkan 4 digit awal dan 4 digit akhir', () => {
    expect(samarkanNik('1271010101010001')).toBe('1271********0001');
    expect(samarkanNik('123456')).toBe('******');
  });
});
