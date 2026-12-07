import { CACHE_STATUS_MS, StatusAkunService } from './status-akun.service';

describe('StatusAkunService (BUG-043)', () => {
  const siapkan = (baris: { is_active: boolean; deleted_at: Date | null; activated_at: Date | null } | null) => {
    const ref = { baris, kueri: 0 };
    const manager = { yayasan: { user: { findUnique: async () => { ref.kueri += 1; return ref.baris; } } } };
    return { svc: new StatusAkunService(manager as never), ref };
  };
  const aktif = { is_active: true, deleted_at: null, activated_at: new Date() };

  it('status aktif penuh disimpan sampai kedaluwarsa, lalu dibaca ulang', async () => {
    const { svc, ref } = siapkan(aktif);
    await svc.status('u', 0);
    await svc.status('u', 1000);
    expect(ref.kueri).toBe(1);
    await svc.status('u', CACHE_STATUS_MS + 1);
    expect(ref.kueri).toBe(2);
  });

  it('status buruk tidak disimpan: akun yang diaktifkan kembali langsung diterima', async () => {
    const { svc, ref } = siapkan({ ...aktif, is_active: false });
    expect(await svc.status('u', 0)).toEqual({ aktif: false, belumAktif: false });
    ref.baris = aktif;
    expect(await svc.status('u', 1)).toEqual({ aktif: true, belumAktif: false });
  });

  it('belum aktif tidak disimpan: sesudah ganti sandi langsung aktif penuh', async () => {
    const { svc, ref } = siapkan({ ...aktif, activated_at: null });
    expect((await svc.status('u', 0)).belumAktif).toBe(true);
    ref.baris = aktif;
    expect((await svc.status('u', 1)).belumAktif).toBe(false);
  });

  it('akun tidak ada atau dihapus: tidak aktif; lupakan membuang cache', async () => {
    expect((await siapkan(null).svc.status('u')).aktif).toBe(false);
    expect((await siapkan({ ...aktif, deleted_at: new Date() }).svc.status('u')).aktif).toBe(false);
    const { svc, ref } = siapkan(aktif);
    await svc.status('u', 0);
    svc.lupakan('u');
    await svc.status('u', 1);
    expect(ref.kueri).toBe(2);
  });

  it('akun ORANG_TUA dengan bolehBelumAktif=true ikut di-cache tanpa membocori pemanggil standar', async () => {
    const { svc, ref } = siapkan({ ...aktif, activated_at: null });
    expect((await svc.status('ortu', 0, true)).belumAktif).toBe(true);
    expect((await svc.status('ortu', 1000, true)).belumAktif).toBe(true);
    expect(ref.kueri).toBe(1);
    // Pemanggil non-ortu (bolehBelumAktif=false) tidak memakai entri belumAktif=true dan memeriksa ulang.
    await svc.status('ortu', 1001, false);
    expect(ref.kueri).toBe(2);
  });
});
