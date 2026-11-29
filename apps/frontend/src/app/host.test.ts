import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// host.ts membaca `location` saat diimpor, jadi lingkungan browser dipalsukan dulu.
let resolveHost: typeof import('./host').resolveHost;

beforeAll(async () => {
  vi.stubGlobal('location', { hostname: 'localhost', search: '' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  ({ resolveHost } = await import('./host'));
});
afterAll(() => vi.unstubAllGlobals());

describe('resolveHost', () => {
  it('subdomain jenjang → mode jenjang dengan X-Jenjang dari subdomain', () => {
    expect(resolveHost('smktr.sekolah.test', false, null)).toEqual({ mode: 'jenjang', jenjang: 'SMKTR' });
    expect(resolveHost('smkbm.sekolah.test', false, null)).toEqual({ mode: 'jenjang', jenjang: 'SMKBM' });
    // Kode lama `smk` tidak lagi dikenal: SMK sudah dipecah menjadi dua sekolah.
    expect(resolveHost('smk.sekolah.test', false, null)).toEqual({ mode: 'invalid', jenjang: null });
    expect(resolveHost('MTS.sekolah.test', false, null)).toEqual({ mode: 'jenjang', jenjang: 'MTS' });
  });

  it('Gelombang 3 · S1: ppdb.<domain> → mode ppdb tanpa jenjang, dan ?jenjang=PPDB di dev', () => {
    expect(resolveHost('ppdb.sekolah.test', false, null)).toEqual({ mode: 'ppdb', jenjang: null });
    expect(resolveHost('PPDB.sekolah.test', false, null)).toEqual({ mode: 'ppdb', jenjang: null });
    expect(resolveHost('localhost', true, 'ppdb')).toEqual({ mode: 'ppdb', jenjang: null });
    expect(resolveHost('localhost', false, 'ppdb')).toEqual({ mode: 'invalid', jenjang: null });
  });

  it('Gelombang 3 · S2: perpustakaan.<domain> → mode perpustakaan tanpa jenjang, dan ?jenjang=PERPUSTAKAAN di dev', () => {
    expect(resolveHost('perpustakaan.sekolah.test', false, null)).toEqual({ mode: 'perpustakaan', jenjang: null });
    expect(resolveHost('localhost', true, 'perpustakaan')).toEqual({ mode: 'perpustakaan', jenjang: null });
    expect(resolveHost('localhost', false, 'perpustakaan')).toEqual({ mode: 'invalid', jenjang: null });
  });

  it('Gelombang 3 · S3: verifikasi.<domain> → mode verifikasi tanpa jenjang, dan ?jenjang=VERIFIKASI di dev', () => {
    expect(resolveHost('verifikasi.sekolah.test', false, null)).toEqual({ mode: 'verifikasi', jenjang: null });
    expect(resolveHost('localhost', true, 'verifikasi')).toEqual({ mode: 'verifikasi', jenjang: null });
    expect(resolveHost('localhost', false, 'verifikasi')).toEqual({ mode: 'invalid', jenjang: null });
  });

  it('admin.<domain> → yayasan, sso.<domain> → sso, dan siakad.<domain> → siakad tanpa jenjang', () => {
    expect(resolveHost('admin.sekolah.test', false, null)).toEqual({ mode: 'yayasan', jenjang: null });
    expect(resolveHost('sso.sekolah.test', false, null)).toEqual({ mode: 'sso', jenjang: null });
    expect(resolveHost('siakad.sekolah.test', false, null)).toEqual({ mode: 'siakad', jenjang: null });
  });

  it('subdomain tidak dikenal → invalid', () => {
    expect(resolveHost('www.sekolah.test', false, null)).toEqual({ mode: 'invalid', jenjang: null });
    expect(resolveHost('paud.sekolah.test', false, null)).toEqual({ mode: 'invalid', jenjang: null });
  });

  it('localhost hanya berlaku di dev, memakai pilihan dev', () => {
    expect(resolveHost('localhost', false, 'SD')).toEqual({ mode: 'invalid', jenjang: null });
    expect(resolveHost('localhost', true, 'sma')).toEqual({ mode: 'jenjang', jenjang: 'SMA' });
    expect(resolveHost('localhost', true, 'YAYASAN')).toEqual({ mode: 'yayasan', jenjang: null });
    expect(resolveHost('localhost', true, 'SSO')).toEqual({ mode: 'sso', jenjang: null });
    expect(resolveHost('localhost', true, 'SIAKAD')).toEqual({ mode: 'siakad', jenjang: null });
    expect(resolveHost('localhost', true, 'ngawur')).toEqual({ mode: 'invalid', jenjang: null });
  });
});
