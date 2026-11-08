import { describe, expect, it } from 'vitest';
import { HALAMAN } from './halaman';
import { ROUTES } from './routes.config';

describe('konfigurasi route', () => {
  const nonPublik = ROUTES.filter((r) => r.portal !== 'publik');

  it('kode dan path unik', () => {
    expect(new Set(ROUTES.map((r) => r.kode)).size).toBe(ROUTES.length);
    expect(new Set(ROUTES.map((r) => r.path)).size).toBe(ROUTES.length);
  });

  it('fail-closed: setiap route non-publik mendeklarasikan roles', () => {
    for (const r of nonPublik) expect(r.roles?.length, `${r.kode} tanpa roles`).toBeGreaterThan(0);
  });

  it('setiap halaman terdaftar punya route (tidak ada halaman yatim)', () => {
    const kode = new Set(ROUTES.map((r) => r.kode));
    for (const k of Object.keys(HALAMAN)) expect(kode.has(k), `${k} ada di HALAMAN tetapi tidak di ROUTES`).toBe(true);
  });

  it('route yang punya menu juga punya halaman (menu tidak mengarah ke 404)', () => {
    for (const r of ROUTES.filter((x) => x.menu)) expect(HALAMAN[r.kode], `${r.kode} bermenu tanpa halaman`).toBeDefined();
  });
});
