import type { AuthUser } from '../../common/guards/access';
import { DashboardService } from './dashboard.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: [] as string[] };
const user = (...roles: AuthUser['roles']): AuthUser => ({ sub: 'u-1', jenjang: ['SMKTR'], roles });

const hasilSql = { tahun_ajaran: '2026/2027', semester: 'Semester Ganjil', dasar_rincian: 'PEMINATAN', rincian: [], belum_ditempatkan: 0 };

function buat(jenjang = 'SMKTR') {
  const log: { sql: string[]; nilai: unknown[][]; aktor: unknown[] } = { sql: [], nilai: [], aktor: [] };
  const tx = {
    $queryRaw: async (strings: TemplateStringsArray, ...nilai: unknown[]) => { log.sql.push(strings.join('?')); log.nilai.push(nilai); return [{ hasil: hasilSql }]; },
  };
  const tenant = {
    jenjang,
    transaksi: async (a: unknown, fn: (t: Baris) => Promise<unknown>) => { log.aktor.push(a); return fn(tx); },
  };
  return { svc: new DashboardService(tenant as never), log };
}

describe('DashboardService.jenjang', () => {
  it('memanggil fn_dashboard_jenjang dalam transaksi aktor dan menambahkan kode unit', async () => {
    const { svc, log } = buat('SMKBM');
    const r = await svc.jenjang(user({ role: 'ADMIN_JENJANG', jenjang: 'SMKBM' }), aktor);
    expect(log.aktor).toEqual([aktor]);
    expect(log.sql[0]).toContain('fn_dashboard_jenjang');
    expect(r.data).toMatchObject({ jenjang: 'SMKBM', tahun_ajaran: '2026/2027', dasar_rincian: 'PEMINATAN' });
  });

  it.each([
    ['ADMIN_JENJANG saja: tanpa angka eksekutif', [{ role: 'ADMIN_JENJANG', jenjang: 'SMKTR' }], false],
    ['KEPALA_SEKOLAH: dengan angka eksekutif', [{ role: 'KEPALA_SEKOLAH', jenjang: 'SMKTR' }], true],
    ['SUPER_ADMIN (global): dengan angka eksekutif', [{ role: 'SUPER_ADMIN', jenjang: null }], true],
    ['AJ + KS sekaligus: gabungan kedua kolom', [{ role: 'ADMIN_JENJANG', jenjang: 'SMKTR' }, { role: 'KEPALA_SEKOLAH', jenjang: 'SMKTR' }], true],
    ['KS di sekolah LAIN tidak berlaku di sini', [{ role: 'ADMIN_JENJANG', jenjang: 'SMKTR' }, { role: 'KEPALA_SEKOLAH', jenjang: 'SMKBM' }], false],
  ] as const)('%s', async (_nama, roles, eksekutif) => {
    const { svc, log } = buat('SMKTR');
    await svc.jenjang(user(...roles), aktor);
    expect(log.nilai[0]).toEqual([eksekutif]);
  });
});
