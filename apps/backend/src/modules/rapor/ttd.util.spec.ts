import { signTtd, tautanVerifikasi, uraiToken, verifyTtd } from './ttd.util';

const RAHASIA = 'rahasia-uji';
const REC = '11111111-1111-4111-8111-111111111111';
const STO = '22222222-2222-4222-8222-222222222222';

describe('ttd.util', () => {
  it('menghasilkan HMAC-SHA256 heksadesimal 64 karakter yang deterministik', () => {
    const a = signTtd('smp', 'RAPOR', REC, STO, RAHASIA);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(signTtd('SMP', 'RAPOR', REC, STO, RAHASIA)).toBe(a); // jenjang dinormalkan ke huruf besar
  });

  it('memverifikasi tanda tangan yang benar dan menolak setiap bagian yang diubah', () => {
    const h = signTtd('SMP', 'RAPOR', REC, STO, RAHASIA);
    expect(verifyTtd(h, 'SMP', 'RAPOR', REC, STO, RAHASIA)).toBe(true);
    expect(verifyTtd(h, 'SMA', 'RAPOR', REC, STO, RAHASIA)).toBe(false);
    expect(verifyTtd(h, 'SMP', 'SURAT', REC, STO, RAHASIA)).toBe(false);
    expect(verifyTtd(h, 'SMP', 'RAPOR', STO, STO, RAHASIA)).toBe(false);
    expect(verifyTtd(h, 'SMP', 'RAPOR', REC, REC, RAHASIA)).toBe(false);
    expect(verifyTtd(h, 'SMP', 'RAPOR', REC, STO, 'rahasia-lain')).toBe(false);
  });

  it('menolak HMAC yang bukan heksadesimal 64 karakter tanpa melempar galat', () => {
    expect(verifyTtd('', 'SMP', 'RAPOR', REC, STO, RAHASIA)).toBe(false);
    expect(verifyTtd('zz'.repeat(32), 'SMP', 'RAPOR', REC, STO, RAHASIA)).toBe(false);
    expect(verifyTtd('ab', 'SMP', 'RAPOR', REC, STO, RAHASIA)).toBe(false);
  });

  it('membentuk dan menguraikan tautan verifikasi', () => {
    const h = signTtd('SMP', 'RAPOR', REC, STO, RAHASIA);
    const url = tautanVerifikasi('https://api.contoh.sch.id/', STO, h);
    expect(url).toBe(`https://api.contoh.sch.id/api/v1/verifikasi/${STO}.${h}`);
    expect(uraiToken(`${STO}.${h}`)).toEqual({ idStorage: STO, hmac: h });
    expect(uraiToken('bukan-token')).toBeNull();
    expect(uraiToken(`${STO}.${h}x`)).toBeNull();
  });
});

describe('tautanHalamanVerifikasi (GAP-21)', () => {
  it('menunjuk ke halaman PUB-05, garis miring akhir dibuang', async () => {
    const { tautanHalamanVerifikasi } = await import('./ttd.util');
    expect(tautanHalamanVerifikasi('https://admin.contoh.sch.id/', 'abc.def')).toBe('https://admin.contoh.sch.id/verifikasi/abc.def');
  });
});
