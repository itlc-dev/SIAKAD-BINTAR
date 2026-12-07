import { MemoryCache } from './cache';

describe('MemoryCache', () => {
  it('menyimpan, mempromosikan LRU, dan menghormati TTL', () => {
    let waktu = 1000;
    const cache = new MemoryCache<string>({ ttlMs: 500, maxEntries: 2, sekarang: () => waktu });

    cache.set('a', 'satu');
    cache.set('b', 'dua');
    // Baca 'a' mempromosikannya sebagai MRU sehingga 'b' menjadi yang paling lama tidak dipakai.
    expect(cache.get('a')).toBe('satu');

    cache.set('c', 'tiga');
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe('satu');
    expect(cache.get('c')).toBe('tiga');

    waktu += 500;
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it('mendeduplikasi getOrLoad serentak dan mendukung nilai null/0/false', async () => {
    const cache = new MemoryCache<number | null>({ ttlMs: 5000, maxEntries: 10 });
    let panggilan = 0;
    const loader = async () => {
      panggilan += 1;
      await new Promise((r) => setTimeout(r, 15));
      return panggilan === 1 ? 0 : 99;
    };

    const hasil = await Promise.all(Array.from({ length: 10 }, () => cache.getOrLoad('nol', loader)));
    expect(hasil).toEqual(Array(10).fill(0));
    expect(panggilan).toBe(1);
    expect(await cache.getOrLoad('nol', loader)).toBe(0);
    expect(panggilan).toBe(1);

    // Nilai null juga dianggap cache hit yang sah.
    let callNull = 0;
    expect(await cache.getOrLoad('kosong', async () => { callNull += 1; return null; })).toBeNull();
    expect(await cache.getOrLoad('kosong', async () => { callNull += 1; return 123; })).toBeNull();
    expect(callNull).toBe(1);
  });

  it('tidak meracuni cache saat loader gagal atau diinvalidasi di tengah eksekusi', async () => {
    const cache = new MemoryCache<string>({ ttlMs: 5000, maxEntries: 10 });
    let percobaan = 0;
    await expect(
      cache.getOrLoad('gagal', async () => {
        percobaan += 1;
        throw new Error('DB putus');
      }),
    ).rejects.toThrow('DB putus');
    expect(await cache.getOrLoad('gagal', async () => { percobaan += 1; return 'ok'; })).toBe('ok');
    expect(percobaan).toBe(2);

    // Invalidasi saat in-flight mencegah nilai lama tersimpan.
    let selesaikan!: (v: string) => void;
    const menunggu = cache.getOrLoad('race', () => new Promise<string>((r) => { selesaikan = r; }));
    cache.del('race');
    selesaikan('basi');
    expect(await menunggu).toBe('basi');
    expect(cache.get('race')).toBeUndefined();

    cache.set('smp:1', 'x');
    cache.set('smp:2', 'y');
    cache.set('sd:1', 'z');
    cache.delPrefix('smp:');
    expect(cache.get('smp:1')).toBeUndefined();
    expect(cache.get('smp:2')).toBeUndefined();
    expect(cache.get('sd:1')).toBe('z');
  });
});
