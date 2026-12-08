import { JENJANG_LIST, type AuthMe } from '@siakad/shared-types';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// portal.ts mengimpor host.ts yang membaca `location` saat diimpor, jadi lingkungan browser dipalsukan dulu (pola host.test.ts).
let urlJenjang: typeof import('./portal').urlJenjang;
let urlUnit: typeof import('./portal').urlUnit;
let urlSso: typeof import('./portal').urlSso;
let urlSsoBeranda: typeof import('./portal').urlSsoBeranda;
let urlSiakad: typeof import('./portal').urlSiakad;
let returnToSah: typeof import('./portal').returnToSah;
let tujuanUnitTersedia: typeof import('./portal').tujuanUnitTersedia;
let bolehPortalYayasan: typeof import('./portal').bolehPortalYayasan;
let aksesSemuaJenjang: typeof import('./portal').aksesSemuaJenjang;
let hostLokal: typeof import('./host').hostLokal;

beforeAll(async () => {
  vi.stubGlobal('location', { hostname: 'localhost', search: '' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  ({ urlJenjang, urlUnit, urlSso, urlSsoBeranda, urlSiakad, returnToSah, tujuanUnitTersedia, bolehPortalYayasan, aksesSemuaJenjang } = await import('./portal'));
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

const buatUser = (o: Partial<AuthMe>): AuthMe => ({
  id: 'u-1',
  username: 'budi',
  nama_lengkap: 'Budi',
  email: null,
  avatar_url: null,
  roles: [{ role: 'GURU', jenjang: 'SMA' }],
  jenjang: ['SMA'],
  must_change_password: false,
  ...o,
});

describe('SSO internal: urlUnit, urlSso, tujuanUnitTersedia, dan returnToSah', () => {
  it('urlUnit mengarah ke beranda unit tujuan (bukan /login)', () => {
    expect(urlUnit('SMA', '/', lokasi('https:', 'siakad.ypbinatarunajaya.sch.id'))).toBe('https://sma.ypbinatarunajaya.sch.id/');
    expect(urlUnit('admin', '/', lokasi('https:', 'siakad.ypbinatarunajaya.sch.id'))).toBe('https://admin.ypbinatarunajaya.sch.id/');
    expect(urlUnit('SMKBM', '/', lokasi('http:', 'localhost', '5173'))).toBe('http://localhost:5173/?jenjang=SMKBM');
    expect(urlUnit('admin', '/', lokasi('http:', 'localhost', '5173'))).toBe('http://localhost:5173/?jenjang=YAYASAN');
  });

  it('urlSso, urlSsoBeranda, dan urlSiakad memisahkan subdomain sso. dan siakad.', () => {
    expect(urlSso(undefined, lokasi('https:', 'sma.ypbinatarunajaya.sch.id'))).toBe('https://sso.ypbinatarunajaya.sch.id/login');
    expect(urlSso('https://sma.ypbinatarunajaya.sch.id/admin/nilai', lokasi('https:', 'sma.ypbinatarunajaya.sch.id'))).toBe(
      'https://sso.ypbinatarunajaya.sch.id/login?return_to=https%3A%2F%2Fsma.ypbinatarunajaya.sch.id%2Fadmin%2Fnilai',
    );
    expect(urlSso(undefined, lokasi('http:', 'localhost', '5173'))).toBe('http://localhost:5173/login?jenjang=SSO');
    expect(urlSsoBeranda('/aplikasi', lokasi('https:', 'sd.ypbinatarunajaya.sch.id'))).toBe('https://sso.ypbinatarunajaya.sch.id/aplikasi');
    expect(urlSiakad('/', lokasi('https:', 'sso.ypbinatarunajaya.sch.id'))).toBe('https://siakad.ypbinatarunajaya.sch.id/');
    expect(urlSiakad('/pilih-unit', lokasi('http:', 'localhost', '5173'))).toBe('http://localhost:5173/pilih-unit?jenjang=SIAKAD');
  });

  it('tujuanUnitTersedia mengurutkan Portal Yayasan lebih dulu untuk role global', () => {
    expect(tujuanUnitTersedia(buatUser({ jenjang: ['SMA'] }))).toEqual(['SMA']);
    expect(tujuanUnitTersedia(buatUser({ jenjang: ['SMA', 'SMP'] }))).toEqual(['SMP', 'SMA']);
    expect(tujuanUnitTersedia(buatUser({
      roles: [{ role: 'SUPER_ADMIN', jenjang: null }],
      jenjang: [...JENJANG_LIST],
    }))).toEqual(['admin', ...JENJANG_LIST]);

    const pengurusYayasan = buatUser({
      roles: [{ role: 'YAYASAN', jenjang: null }],
      jenjang: [],
    });
    expect(bolehPortalYayasan(pengurusYayasan)).toBe(true);
    expect(aksesSemuaJenjang(pengurusYayasan)).toBe(false);
    expect(tujuanUnitTersedia(pengurusYayasan)).toEqual(['admin']);
  });

  it('returnToSah hanya meloloskan subdomain resmi yang boleh diakses user (anti open-redirect dan redirect loop)', () => {
    const ssoProd = lokasi('https:', 'sso.ypbinatarunajaya.sch.id');
    const guruSma = buatUser({ jenjang: ['SMA'], roles: [{ role: 'GURU', jenjang: 'SMA' }] });
    const superAdmin = buatUser({ roles: [{ role: 'SUPER_ADMIN', jenjang: null }], jenjang: [...JENJANG_LIST] });
    const pengurusYayasan = buatUser({ roles: [{ role: 'YAYASAN', jenjang: null }], jenjang: [] });

    expect(returnToSah('https://sma.ypbinatarunajaya.sch.id/admin/nilai?tab=1', guruSma, ssoProd)).toBe(
      'https://sma.ypbinatarunajaya.sch.id/admin/nilai?tab=1',
    );
    // Hub siakad. sah sebagai tujuan dari sso., tetapi ditolak di siakad. sendiri (izinkanSiakad=false)
    expect(returnToSah('https://siakad.ypbinatarunajaya.sch.id/', guruSma, ssoProd)).toBe('https://siakad.ypbinatarunajaya.sch.id/');
    expect(returnToSah('https://siakad.ypbinatarunajaya.sch.id/', guruSma, ssoProd, false)).toBeNull();
    // Tidak punya akses SMP atau admin yayasan -> ditolak
    expect(returnToSah('https://smp.ypbinatarunajaya.sch.id/admin', guruSma, ssoProd)).toBeNull();
    expect(returnToSah('https://admin.ypbinatarunajaya.sch.id/', guruSma, ssoProd)).toBeNull();
    expect(returnToSah('https://admin.ypbinatarunajaya.sch.id/', superAdmin, ssoProd)).toBe('https://admin.ypbinatarunajaya.sch.id/');
    // YAYASAN boleh ke Portal Yayasan, tetapi ditolak pada subdomain unit jenjang
    expect(returnToSah('https://admin.ypbinatarunajaya.sch.id/yayasan/dasbor', pengurusYayasan, ssoProd)).toBe(
      'https://admin.ypbinatarunajaya.sch.id/yayasan/dasbor',
    );
    expect(returnToSah('https://sd.ypbinatarunajaya.sch.id/admin', pengurusYayasan, ssoProd)).toBeNull();
    // Domain luar, protokol berbeda, dan redirect loop ke sso. -> ditolak
    expect(returnToSah('https://evil.example/admin', superAdmin, ssoProd)).toBeNull();
    expect(returnToSah('http://sma.ypbinatarunajaya.sch.id/admin', superAdmin, ssoProd)).toBeNull();
    expect(returnToSah('https://sso.ypbinatarunajaya.sch.id/login', superAdmin, ssoProd)).toBeNull();
    expect(returnToSah('javascript:alert(1)', superAdmin, ssoProd)).toBeNull();
  });
});
