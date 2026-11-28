import type { AuthMe } from '@siakad/shared-types';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let LauncherSsoPage: typeof import('./LauncherSsoPage').LauncherSsoPage;

beforeAll(async () => {
  vi.stubGlobal('location', { hostname: 'sso.ypbinatarunajaya.sch.id', host: 'sso.ypbinatarunajaya.sch.id', protocol: 'https:', port: '', search: '' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal('window', { addEventListener: () => undefined });
  ({ LauncherSsoPage } = await import('./LauncherSsoPage'));
}, 20_000);

afterAll(() => vi.unstubAllGlobals());

describe('LauncherSsoPage (sso.<domain>/aplikasi)', () => {
  it('menampilkan kartu SIAKAD mengarah ke siakad.<domain>/ dengan ringkasan akses user', () => {
    const pengguna: AuthMe = {
      id: 'u-guru',
      username: 'guru.lintas',
      nama_lengkap: 'Budi Santoso',
      email: null,
      avatar_url: null,
      roles: [
        { role: 'GURU', jenjang: 'SD' },
        { role: 'GURU', jenjang: 'SMP' },
      ],
      jenjang: ['SD', 'SMP'],
      must_change_password: false,
    };

    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/aplikasi']}>
        <LauncherSsoPage pengguna={pengguna} />
      </MemoryRouter>,
    );

    expect(html).toContain('Layanan Bina Taruna');
    expect(html).toContain('Budi Santoso');
    expect(html).toContain('SIAKAD Bina Taruna');
    expect(html).toContain('https://siakad.ypbinatarunajaya.sch.id/');
    expect(html).toContain('Akses: SD, SMP');
    expect(html).toContain('Keluar dari akun ini');
  });
});
