import { JENJANG_LIST } from '@siakad/shared-types';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// portal.ts mengimpor host.ts yang membaca `location` saat diimpor, jadi lingkungan browser dipalsukan dulu (pola host.test.ts).
let urlJenjang: typeof import('./portal').urlJenjang;
let hostLokal: typeof import('./host').hostLokal;

beforeAll(async () => {
  vi.stubGlobal('location', { hostname: 'localhost', search: '' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  ({ urlJenjang } = await import('./portal'));
  ({ hostLokal } = await import('./host'));
});
afterAll(() => vi.unstubAllGlobals());

const lokasi = (protocol: string, hostname: string, port = '') => ({ protocol, hostname, port, host: port ? `${hostname}:${port}` : hostname });

describe('urlJenjang: tombol "Buka SIAKAD <jenjang>" pada halaman "Akun Anda tidak terdaftar di sini"', () => {
  it('lokal (localhost): jenjang dipilih lewat ?jenjang= pada alamat yang sama, bukan host "smp" yang tidak ada', () => {
    for (const j of JENJANG_LIST) {
      expect(urlJenjang(j, lokasi('http:', 'localhost', '5173'))).toBe(`http://localhost:5173/login?jenjang=${j}`);
    }
  });

  it('lokal (127.0.0.1) dan tanpa port', () => {
    expect(urlJenjang('SMP', lokasi('http:', '127.0.0.1', '5174'))).toBe('http://127.0.0.1:5174/login?jenjang=SMP');
    expect(urlJenjang('SD', lokasi('http:', 'localhost'))).toBe('http://localhost/login?jenjang=SD');
  });

  it('lokal: "admin" (Portal Yayasan) menjadi ?jenjang=YAYASAN', () => {
    expect(urlJenjang('admin', lokasi('http:', 'localhost', '5173'))).toBe('http://localhost:5173/login?jenjang=YAYASAN');
  });

  it('produksi: mengganti subdomain, mempertahankan protokol dan port', () => {
    expect(urlJenjang('SMP', lokasi('https:', 'admin.ypbinatarunajaya.sch.id'))).toBe('https://smp.ypbinatarunajaya.sch.id/login');
    expect(urlJenjang('SMKTR', lokasi('https:', 'sd.ypbinatarunajaya.sch.id', '8443'))).toBe('https://smktr.ypbinatarunajaya.sch.id:8443/login');
    expect(urlJenjang('admin', lokasi('https:', 'smp.ypbinatarunajaya.sch.id'))).toBe('https://admin.ypbinatarunajaya.sch.id/login');
  });

  it('hostLokal hanya mengenali localhost dan 127.0.0.1', () => {
    expect(hostLokal('localhost')).toBe(true);
    expect(hostLokal('127.0.0.1')).toBe(true);
    expect(hostLokal('smp.ypbinatarunajaya.sch.id')).toBe(false);
    expect(hostLokal('192.168.1.5')).toBe(false);
  });
});
