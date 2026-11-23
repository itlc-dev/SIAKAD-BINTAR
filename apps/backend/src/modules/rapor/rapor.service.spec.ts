import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { RaporService } from './rapor.service';

const user = (role: Role, sub: string) => ({ sub, jenjang: ['SMP'] as Jenjang[], roles: [{ role, jenjang: 'SMP' as Jenjang }] });
const aktor = { id: 'u', roles: ['GURU'] };
const hasil = { dihitung: 20, belum_lengkap: 3, terkunci: 1, dilewati_agama: 0 };

function tenant(pm: unknown, sql: string[] = []) {
  const tx = {
    pengampuMapel: { findUnique: async () => pm },
    $executeRaw: async (s: string[], ...v: unknown[]) => { sql.push(`EXEC:${s.join('?')}|${v.join(',')}`); return 1; },
    $queryRaw: async (s: string[], ...v: unknown[]) => { sql.push(`${s.join('?')}|${v.join(',')}`); return [{ hasil }]; },
  };
  return { jenjang: 'SMP' as Jenjang, transaksi: async (_a: unknown, fn: (t: typeof tx) => Promise<unknown>) => fn(tx) };
}
const pm = { guru: { id_user: 'u-guru' }, rombel: { wali_kelas: { id_user: 'u-wali' } } };

describe('RaporService.hitung', () => {
  it('guru pengampu memanggil sp_hitung_rapor_rombel (bawaan SAS) dan meneruskan hasilnya', async () => {
    const sql: string[] = [];
    const r = await new RaporService(tenant(pm, sql) as never).hitung({ id_pengampu: 'pm-1' }, user('GURU', 'u-guru'), aktor);
    expect(r.data).toEqual(hasil);
    expect(sql[0]).toContain('sp_hitung_rapor_rombel');
    expect(sql[0]).toContain('pm-1,SAS');
  });

  it('BUG-117 (K-13): alasan_override diteruskan ke transaksi saat hitung dan ajukan rapor', async () => {
    const sql: string[] = [];
    const svc = new RaporService(tenant(pm, sql) as never);
    await svc.hitung({ id_pengampu: 'pm-1', alasan_override: 'Koreksi pasca tutup periode' }, user('ADMIN_JENJANG', 'u-admin'), { id: 'u-admin', roles: ['ADMIN_JENJANG'] });
    await svc.ajukan({ id_siswa: ['s-1'], id_semester: 'sem-1', alasan_override: 'Pengajuan susulan disetujui KS' }, { id: 'u-admin', roles: ['ADMIN_JENJANG'] });
    expect(sql.filter((q) => q.includes("set_config('app.alasan_override_periode'"))).toHaveLength(2);
  });

  it('wali kelas rombel dan admin jenjang boleh; guru lain 403; pengampu tidak ada 404', async () => {
    await expect(new RaporService(tenant(pm) as never).hitung({ id_pengampu: 'pm-1', jenis_rapor: 'STS' }, user('WALI_KELAS', 'u-wali'), aktor)).resolves.toBeDefined();
    await expect(new RaporService(tenant(pm) as never).hitung({ id_pengampu: 'pm-1' }, user('ADMIN_JENJANG', 'u-admin'), aktor)).resolves.toBeDefined();
    await expect(new RaporService(tenant(pm) as never).hitung({ id_pengampu: 'pm-1' }, user('GURU', 'u-lain'), aktor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(new RaporService(tenant(null) as never).hitung({ id_pengampu: 'pm-1' }, user('GURU', 'u-guru'), aktor)).rejects.toBeInstanceOf(NotFoundException);
  });
});
