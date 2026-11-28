import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let LoginPage: typeof import('./LoginPage').LoginPage;

beforeAll(async () => {
  vi.stubGlobal('location', { hostname: 'localhost', host: 'localhost:5173', protocol: 'http:', port: '5173', search: '?jenjang=SMKBM' });
  vi.stubGlobal('localStorage', { getItem: () => 'SMKBM', setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal('window', { addEventListener: () => undefined });
  ({ LoginPage } = await import('./LoginPage'));
}, 20_000);
afterAll(() => vi.unstubAllGlobals());

describe('LoginPage (PUB-01)', () => {
  it('merender tampilan baru lengkap dengan pemilih jenjang, form kredensial, dan foto gerbang', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(html).toContain('SIAKAD Bina Taruna');
    expect(html).toContain('Masuk ke SIAKAD SMK-BM');
    expect(html).toContain('SMK Bisnis dan Manajemen');
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('aria-label="Username"');
    expect(html).toContain('aria-label="Password"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('Tampilkan');
    expect(html).toContain('type="submit"');
    expect(html).toContain('MASUK');
    expect(html).toContain('gerbang-bintar.jpg');
    expect(html).toContain('powered-by-itlc.png');
    expect(html).toContain('Selamat Datang di SIAKAD Bina Taruna Medan Jaya');
    expect(html).toContain('© 2026 Yayasan Pendidikan Bina Taruna Jaya');
    expect(html).toContain('Lupa password? Hubungi admin jenjang atau tata usaha.');
    expect(html).not.toContain('Username adalah bagian depan email sekolah Anda');
    expect(html).not.toContain('Setelah direset, masuk dengan tanggal lahir');
  });

  it('mode SSO terpusat menyembunyikan pemilih jenjang dan menampilkan judul netral tanpa tombol Google', async () => {
    vi.resetModules();
    vi.stubGlobal('location', { hostname: 'localhost', host: 'localhost:5173', protocol: 'http:', port: '5173', search: '?jenjang=SSO' });
    vi.stubGlobal('localStorage', { getItem: () => 'SSO', setItem: () => undefined, removeItem: () => undefined });
    vi.stubGlobal('window', { addEventListener: () => undefined });
    const { LoginPage: LoginPageSso } = await import('./LoginPage');
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPageSso />
      </MemoryRouter>,
    );

    expect(html).toContain('SSO Bina Taruna');
    expect(html).toContain('Satu Akun untuk Layanan Yayasan');
    expect(html).not.toContain('aria-haspopup="listbox"');
    expect(html).not.toContain('Masuk dengan Google');
    expect(html).toContain('aria-label="Username"');
    expect(html).toContain('aria-label="Password"');
    expect(html).toContain('MASUK');
  });
});
