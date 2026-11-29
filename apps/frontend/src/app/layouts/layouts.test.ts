import { beforeAll, describe, expect, it, vi } from 'vitest';

// host.ts membaca `location` dan sebagian modul membaca `window` saat diimpor, sedangkan uji berjalan di Node tanpa DOM (USL-008).
const lokasi = { hostname: 'sd.contoh.sch.id', search: '' };
vi.stubGlobal('location', lokasi);
vi.stubGlobal('window', { location: lokasi, addEventListener: () => undefined, removeEventListener: () => undefined });

type Modul = typeof import('./index');
type Rute = typeof import('../routes.config');
let LAYOUT_PORTAL: Modul['LAYOUT_PORTAL'];
let ROUTES: Rute['ROUTES'];

beforeAll(async () => {
  ({ LAYOUT_PORTAL } = await import('./index'));
  ({ ROUTES } = await import('../routes.config'));
});

describe('LAYOUT_PORTAL', () => {
  it('setiap portal berlogin yang dipakai routes.config punya layout', () => {
    const portal = new Set(ROUTES.map((r) => r.portal).filter((p) => p !== 'publik'));
    for (const p of portal) expect(typeof LAYOUT_PORTAL[p as keyof typeof LAYOUT_PORTAL], `layout portal ${p}`).toBe('function');
  });

  it('tepat lima layout berlogin (PLAN frontend §4.2)', () => {
    expect(Object.keys(LAYOUT_PORTAL).sort()).toEqual(['admin', 'kasir', 'perpustakaan', 'siswa-ortu', 'yayasan']);
  });

  it('tiap portal memakai komponen yang berbeda', () => {
    expect(new Set(Object.values(LAYOUT_PORTAL)).size).toBe(5);
  });
});
