import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAKS_HALAMAN, ambilSemua } from './semua';

const hubungi = vi.fn();
vi.mock('../../lib/api-client', () => ({ ambil: (...a: unknown[]) => hubungi(...a) }));

const halaman = (n: number, baris: number, totalHalaman: number, total: number) => ({
  data: Array.from({ length: baris }, (_, i) => ({ id: `p${n}-${i}` })), meta: { page: n, limit: 100, total, total_pages: totalHalaman }, message: 'ok',
});

beforeEach(() => hubungi.mockReset());

describe('ambilSemua (BUG-111: dropdown terpotong di 100 data)', () => {
  it('satu halaman: satu permintaan dengan limit 100 dan parameter tambahan', async () => {
    hubungi.mockResolvedValueOnce(halaman(1, 30, 1, 30));
    const r = await ambilSemua<{ id: string }>('/mapel', { is_active: true });
    expect(hubungi).toHaveBeenCalledTimes(1);
    expect(hubungi).toHaveBeenCalledWith('/mapel', { params: { is_active: true, limit: 100, page: 1 } });
    expect(r.data).toHaveLength(30);
  });

  it('176 pengampu (2 halaman): semua baris digabung berurutan, tidak terpotong di 100', async () => {
    hubungi.mockResolvedValueOnce(halaman(1, 100, 2, 176)).mockResolvedValueOnce(halaman(2, 76, 2, 176));
    const r = await ambilSemua<{ id: string }>('/pengampu', { id_semester: 's-1' });
    expect(hubungi).toHaveBeenCalledTimes(2);
    expect(hubungi.mock.calls[1]![1]).toEqual({ params: { id_semester: 's-1', limit: 100, page: 2 } });
    expect(r.data).toHaveLength(176);
    expect(r.data[0]!.id).toBe('p1-0');
    expect(r.data[175]!.id).toBe('p2-75');
  });

  it('meta hasil menyatakan satu halaman berisi semuanya (total sama dengan jumlah baris)', async () => {
    hubungi.mockResolvedValueOnce(halaman(1, 100, 2, 130)).mockResolvedValueOnce(halaman(2, 30, 2, 130));
    const r = await ambilSemua('/guru');
    expect(r.meta).toEqual({ page: 1, limit: 130, total: 130, total_pages: 1 });
    expect(r.message).toBe('ok');
  });

  it('berhenti bila halaman kosong walau total_pages lebih besar, dan bila tanpa meta', async () => {
    hubungi.mockResolvedValueOnce(halaman(1, 100, 5, 500)).mockResolvedValueOnce(halaman(2, 0, 5, 500));
    expect((await ambilSemua('/x')).data).toHaveLength(100);
    expect(hubungi).toHaveBeenCalledTimes(2);
    hubungi.mockReset();
    hubungi.mockResolvedValueOnce({ data: [{ id: 'a' }], meta: null, message: '' });
    const tanpaMeta = await ambilSemua('/y');
    expect(hubungi).toHaveBeenCalledTimes(1);
    expect(tanpaMeta.meta).toBeNull();
  });

  it('galat di halaman mana pun menggagalkan seluruhnya (tidak ada dropdown setengah terisi)', async () => {
    hubungi.mockResolvedValueOnce(halaman(1, 100, 3, 250)).mockRejectedValueOnce(new Error('putus'));
    await expect(ambilSemua('/pengampu')).rejects.toThrow('putus');
  });

  it('pagar: server yang selalu mengaku punya halaman lagi dihentikan di MAKS_HALAMAN', async () => {
    hubungi.mockImplementation(async () => halaman(1, 1, 100000, 100000));
    const r = await ambilSemua('/liar');
    expect(hubungi).toHaveBeenCalledTimes(MAKS_HALAMAN);
    expect(r.data).toHaveLength(MAKS_HALAMAN);
  });
});
