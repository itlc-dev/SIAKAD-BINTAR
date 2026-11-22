import { describe, expect, it } from 'vitest';
import { paramDaftarSiswa, tahunMasukSah } from './query';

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

describe('filter siswa (PRM-08, BUG-077)', () => {
  it('filter kosong tidak dikirim; yang terisi dikirim', () => {
    const p = paramDaftarSiswa({ page: 1, limit: 10, q: '', status_siswa: '', tingkat: '10', belum_berrombel: true, jenis_kelamin: 'P' });
    expect(p).toMatchObject({ tingkat: '10', belum_berrombel: true, jenis_kelamin: 'P' });
    expect(p.status_siswa).toBeUndefined();
    expect(paramDaftarSiswa({ page: 1, limit: 10, q: '', belum_berrombel: false }).belum_berrombel).toBeUndefined();
  });
  it('tahun masuk hanya 4 digit', () => {
    expect(tahunMasukSah(' 2024 ')).toBe('2024');
    expect(tahunMasukSah('20')).toBe('');
    expect(tahunMasukSah('abcd')).toBe('');
  });
});
