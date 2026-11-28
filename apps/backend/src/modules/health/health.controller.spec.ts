import { JENJANG_LIST } from '@siakad/shared-types';
import { HealthController } from './health.controller';

describe('HealthController (/health & /health/db)', () => {
  it('GET /health menjalankan SELECT 1 pada schema_yayasan', async () => {
    let dipanggil = false;
    const manager = {
      yayasan: {
        $queryRaw: async () => {
          dipanggil = true;
          return [{ '?column?': 1 }];
        },
      },
      jenjang: () => ({ $queryRaw: async () => [] }),
    };
    const tenant = { transaksiYayasan: async () => [] };
    const ctrl = new HealthController(manager as never, tenant as never);
    expect(await ctrl.check()).toEqual({ status: 'up' });
    expect(dipanggil).toBe(true);
  });

  it('GET /health/db mengembalikan status schema yayasan, 6 jenjang, dan lock_tunggu', async () => {
    const manager = {
      yayasan: { $queryRaw: async () => [{ ok: 1 }] },
      jenjang: (j: string) => ({
        $queryRaw: async () => {
          if (j === 'SMKBM') throw new Error('timeout');
          return [{ ok: 1 }];
        },
      }),
    };
    const locks = [
      { pid_menunggu: 10, user_menunggu: 'siakad_app', lama_menunggu_ms: 1500, kueri_menunggu: 'UPDATE ...', pid_memblokir: 9, kueri_memblokir: 'SELECT ... FOR UPDATE', status_pemblokir: 'idle in transaction' },
    ];
    const tenant = {
      transaksiYayasan: async (_a: unknown, fn: (tx: { $queryRaw: () => Promise<unknown> }) => Promise<unknown>) =>
        fn({ $queryRaw: async () => locks }),
    };
    const ctrl = new HealthController(manager as never, tenant as never);
    const r = await ctrl.db({ id: 'u-sa', roles: ['SUPER_ADMIN'] });
    expect(r.status).toBe('degraded');
    expect(r.yayasan).toBe('up');
    expect(Object.keys(r.jenjang)).toEqual([...JENJANG_LIST]);
    expect(r.jenjang.SD).toBe('up');
    expect(r.jenjang.SMKBM).toBe('down');
    expect(r.lock_tunggu).toEqual(locks);
  });
});
