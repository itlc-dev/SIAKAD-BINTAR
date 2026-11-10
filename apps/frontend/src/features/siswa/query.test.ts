import { describe, expect, it } from 'vitest';
import { paramDaftarSiswa } from './query';

describe('paramDaftarSiswa', () => {
  it('memakai `q` untuk pencarian dan tidak pernah mengirim `search` (backend menolak 400)', () => {
    const params = paramDaftarSiswa({ page: 2, limit: 20, q: 'budi' });
    expect(params).toEqual({ page: 2, limit: 20, q: 'budi' });
    expect(params).not.toHaveProperty('search');
  });

  it('membuang `q` kosong supaya query string bersih', () => {
    const params = paramDaftarSiswa({ page: 1, limit: 20, q: '' });
    expect(params.q).toBeUndefined();
    expect(params).not.toHaveProperty('search');
  });
});
