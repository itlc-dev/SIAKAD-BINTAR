import type { AuthMe, PeriodeUjianBaris } from '@siakad/shared-types';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let AlurKesiapanUjian: typeof import('./AlurKesiapanUjian').AlurKesiapanUjian;

beforeAll(async () => {
  vi.stubGlobal('location', { hostname: 'sd.ypbinatarunajaya.sch.id', host: 'sd.ypbinatarunajaya.sch.id', protocol: 'https:', port: '', search: '' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal('window', { addEventListener: () => undefined });
  ({ AlurKesiapanUjian } = await import('./AlurKesiapanUjian'));
}, 20_000);

afterAll(() => vi.unstubAllGlobals());

const contohPeriode: PeriodeUjianBaris = {
  id: 'per-1',
  id_semester: 'sem-1',
  nama_semester: '2026/2027 Ganjil',
  kode_tahun_ajaran: '2026/2027',
  semester_ke: 1,
  jenis_ujian: 'PAS',
  tgl_mulai: '2026-12-07',
  tgl_selesai: '2026-12-18',
  is_active: true,
  status_penempatan: 'DRAFT',
  jumlah_jadwal: 6,
  terkunci: true,
  kartu: { REGULAR_UNLOCKED: 20, TEMPORARY_OVERRIDE: 2, EXPIRED_OVERRIDE: 0, BLOCKED: 3 },
};

const buatUser = (role: AuthMe['roles'][number]['role']): AuthMe => ({
  id: `u-${role.toLowerCase()}`,
  username: role.toLowerCase(),
  nama_lengkap: `Akun ${role}`,
  email: null,
  avatar_url: null,
  roles: [{ role, jenjang: 'SD' }],
  jenjang: ['SD'],
  must_change_password: false,
});

describe('AlurKesiapanUjian', () => {
  it('ADMIN_JENJANG melihat keempat tahap sebagai tautan tombol aktif dengan aksen jenjang dan URL tujuan sah', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <AlurKesiapanUjian
          periode={contohPeriode}
          tahapAktif="persiapan"
          jumlahSesi={2}
          jumlahRuang={4}
          pengguna={buatUser('ADMIN_JENJANG')}
        />
      </MemoryRouter>,
    );

    expect(html).toContain('var(--warna-aksen)');
    expect(html).toContain('href="/admin/ujian/periode?id_periode=per-1"');
    expect(html).toContain('href="/admin/ujian/penempatan?id_periode=per-1&amp;tab=sesi"');
    expect(html).toContain('href="/admin/ujian/penempatan?id_periode=per-1&amp;tab=penempatan"');
    expect(html).toContain('href="/admin/ujian/kartu?id_periode=per-1"');
    expect(html).not.toContain('cetak-kartu');
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('Sedang dibuka');
    expect(html).toContain('Buka →');
  });

  it('STAF_TU melihat tahap 1-3 terkunci (aria-disabled) dan hanya tahap Cetak Kartu Ujian yang bisa diklik', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <AlurKesiapanUjian
          periode={contohPeriode}
          tahapAktif="cetak"
          pengguna={buatUser('STAF_TU')}
        />
      </MemoryRouter>,
    );

    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('Khusus Admin Jenjang');
    expect(html).toContain('Khusus Admin / Wakasek');
    expect(html).not.toContain('href="/admin/ujian/periode');
    expect(html).not.toContain('href="/admin/ujian/penempatan');
    expect(html).toContain('href="/admin/ujian/kartu?id_periode=per-1"');
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('Sedang dibuka');
  });
});
