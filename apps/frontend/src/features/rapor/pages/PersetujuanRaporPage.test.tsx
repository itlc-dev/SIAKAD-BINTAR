import type { AuthMe, RaporCatatanSiswa } from '@siakad/shared-types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let PersetujuanRaporPage: typeof import('./PersetujuanRaporPage').PersetujuanRaporPage;
let DialogProvider: typeof import('../../../components/ui/Dialogs').DialogProvider;

beforeAll(async () => {
  vi.stubGlobal('location', { hostname: 'sd.ypbinatarunajaya.sch.id', host: 'sd.ypbinatarunajaya.sch.id', protocol: 'https:', port: '', search: '' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal('window', { addEventListener: () => undefined });
  ({ PersetujuanRaporPage } = await import('./PersetujuanRaporPage'));
  ({ DialogProvider } = await import('../../../components/ui/Dialogs'));
}, 20_000);

afterAll(() => vi.unstubAllGlobals());

const buatUser = (role: AuthMe['roles'][number]['role']): AuthMe => ({
  id: `u-${role.toLowerCase()}`,
  username: role.toLowerCase(),
  nama_lengkap: `Akun ${role}`,
  email: null,
  avatar_url: null,
  roles: [{ role, jenjang: role === 'SUPER_ADMIN' ? null : 'SD' }],
  jenjang: ['SD'],
  must_change_password: false,
});

const barisDisetujui: RaporCatatanSiswa = {
  id_siswa: 's-1',
  nomor_urut: 1,
  nama_lengkap: 'Budi Santoso',
  catatan_wali_kelas: 'Baik',
  sakit: 0,
  izin: 0,
  alpha: 0,
  keputusan: null,
  tingkat: 10,
  pilihan_keputusan: [],
  hari_semester: 150,
  status_rapor: 'DISETUJUI',
  is_locked: true,
  mapel_total: 14,
  mapel_lengkap: 14,
  mapel_di_bawah_kkm: 0,
  pdf: 'SIAP',
};

function buatQueryClient() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['SD', 'semester'], {
    data: [{ id: 'sem-1', nama: 'Semester Ganjil', semester_ke: 1, kode_tahun_ajaran: '2026/2027', is_active: true }],
  });
  qc.setQueryData(['SD', 'absensi', 'rombel-saya', 'sem-1'], {
    data: [{ id: 'rom-1', nama_rombel: '10-B', peran: null }],
  });
  qc.setQueryData(['SD', 'rapor', 'antrean-ringkasan', 'sem-1'], {
    data: [{ id_rombel: 'rom-1', nama_rombel: '10-B', total_siswa: 1, draft: 0, diajukan: 0, disetujui: 1 }],
  });
  qc.setQueryData(['SD', 'rapor', 'catatan', 'rom-1', 'sem-1'], {
    data: [barisDisetujui],
  });
  return qc;
}

describe('PersetujuanRaporPage', () => {
  it('KEPALA_SEKOLAH melihat panduan saat semua rapor sudah Disetujui dan tidak melihat tombol Buka ke Draft', () => {
    const qc = buatQueryClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <DialogProvider>
          <MemoryRouter>
            <PersetujuanRaporPage pengguna={buatUser('KEPALA_SEKOLAH')} />
          </MemoryRouter>
        </DialogProvider>
      </QueryClientProvider>,
    );

    expect(html).toContain('Persetujuan Rapor');
    expect(html).toContain('Budi Santoso');
    expect(html).toContain('Kembalikan');
    expect(html).toContain('Admin Jenjang melalui menu Rapor Kelas (tombol Buka)');
    expect(html).not.toContain('Buka ke Draft');
  });

  it('SUPER_ADMIN melihat tombol Buka ke Draft pada baris rapor Disetujui beserta panduannya', () => {
    const qc = buatQueryClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <DialogProvider>
          <MemoryRouter>
            <PersetujuanRaporPage pengguna={buatUser('SUPER_ADMIN')} />
          </MemoryRouter>
        </DialogProvider>
      </QueryClientProvider>,
    );

    expect(html).toContain('Budi Santoso');
    expect(html).toContain('Buka ke Draft');
    expect(html).toContain('klik Buka ke Draft pada baris siswa atau di Pratinjau');
  });
});
