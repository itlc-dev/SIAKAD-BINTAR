import type { AuthMe } from '@siakad/shared-types';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let PilihUnitPage: typeof import('./PilihUnitPage').PilihUnitPage;

beforeAll(async () => {
  vi.stubGlobal('location', { hostname: 'siakad.ypbinatarunajaya.sch.id', host: 'siakad.ypbinatarunajaya.sch.id', protocol: 'https:', port: '', search: '' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal('window', { addEventListener: () => undefined });
  ({ PilihUnitPage } = await import('./PilihUnitPage'));
}, 20_000);

afterAll(() => vi.unstubAllGlobals());

describe('PilihUnitPage (SSO internal)', () => {
  it('merender kartu Portal Yayasan dan seluruh jenjang yang boleh diakses user multi-unit', () => {
    const pengguna: AuthMe = {
      id: 'u-sa',
      username: 'superadmin',
      nama_lengkap: 'Admin Yayasan',
      email: 'admin@ypbinatarunajaya.sch.id',
      avatar_url: null,
      roles: [{ role: 'SUPER_ADMIN', jenjang: null }],
      jenjang: ['SD', 'SMP', 'SMA'],
      must_change_password: false,
    };

    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/pilih-unit']}>
        <PilihUnitPage pengguna={pengguna} />
      </MemoryRouter>,
    );

    expect(html).toContain('Pilih Unit SIAKAD');
    expect(html).toContain('Admin Yayasan');
    expect(html).toContain('https://admin.ypbinatarunajaya.sch.id/');
    expect(html).toContain('https://sd.ypbinatarunajaya.sch.id/');
    expect(html).toContain('https://smp.ypbinatarunajaya.sch.id/');
    expect(html).toContain('https://sma.ypbinatarunajaya.sch.id/');
    expect(html).toContain('Portal Yayasan Bina Taruna');
    expect(html).toContain('Keluar dari akun ini');
  });

  it('menampilkan peringatan bila akun tidak memiliki akses unit mana pun', () => {
    const pengguna: AuthMe = {
      id: 'u-kosong',
      username: 'kosong',
      nama_lengkap: 'User Tanpa Unit',
      email: null,
      avatar_url: null,
      roles: [],
      jenjang: [],
      must_change_password: false,
    };

    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/pilih-unit']}>
        <PilihUnitPage pengguna={pengguna} />
      </MemoryRouter>,
    );

    expect(html).toContain('Akun Anda belum memiliki akses jenjang atau portal');
    expect(html).toContain('Keluar dari akun ini');
  });
});
