export interface MemoryCacheOpsi {
  /** Masa berlaku baku setiap entri dalam milidetik. */
  ttlMs: number;
  /** Jumlah maksimum entri dalam cache; entri terlama dipakai dieviksi (LRU) saat penuh. */
  maxEntries: number;
  /** Sumber waktu untuk pengujian deterministik. */
  sekarang?: () => number;
}

interface Entri<V> {
  val: V;
  sampai: number;
}

/**
 * Cache memori terbatas L0 per proses dengan eviksi LRU (lewat urutan sisip `Map`), batas TTL, dan deduplikasi
 * permintaan serentak (`getOrLoad`) untuk meredam burst baca tanpa menambah beban Redis BullMQ (`noeviction`).
 */
export class MemoryCache<V> {
  private readonly data = new Map<string, Entri<V>>();
  private readonly inflight = new Map<string, Promise<V>>();
  private readonly dibatalkan = new Set<string>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly sekarang: () => number;
  private generasiClear = 0;

  constructor(opsi: MemoryCacheOpsi) {
    this.ttlMs = Math.max(1, opsi.ttlMs);
    this.maxEntries = Math.max(1, Math.floor(opsi.maxEntries));
    this.sekarang = opsi.sekarang ?? (() => Date.now());
  }

  get size(): number {
    return this.data.size;
  }

  private ambilSegar(key: string): Entri<V> | undefined {
    const e = this.data.get(key);
    if (!e) return undefined;
    if (e.sampai <= this.sekarang()) {
      this.data.delete(key);
      return undefined;
    }
    // Promosikan ke posisi paling baru di Map (O(1) LRU).
    this.data.delete(key);
    this.data.set(key, e);
    return e;
  }

  get(key: string): V | undefined {
    return this.ambilSegar(key)?.val;
  }

  set(key: string, val: V, ttlMsOverride?: number): void {
    const ttl = ttlMsOverride ?? this.ttlMs;
    if (ttl <= 0) {
      this.data.delete(key);
      return;
    }
    if (this.data.has(key)) {
      this.data.delete(key);
    } else {
      while (this.data.size >= this.maxEntries) {
        const tertua = this.data.keys().next().value;
        if (tertua === undefined) break;
        this.data.delete(tertua);
      }
    }
    this.data.set(key, { val, sampai: this.sekarang() + ttl });
  }

  /**
   * Ambil dari cache bila masih segar, atau jalankan `loader` sekali bagi pemanggil serentak pada kunci yang sama.
   * Penulisan dibatalkan bila kunci sempat diinvalidasi saat `loader` sedang berjalan, dan galat tidak disimpan ke cache.
   */
  getOrLoad(key: string, loader: () => Promise<V>, ttlMsOverride?: number): Promise<V> {
    const segar = this.ambilSegar(key);
    if (segar) return Promise.resolve(segar.val);

    const berjalan = this.inflight.get(key);
    if (berjalan) return berjalan;

    const genAwal = this.generasiClear;
    this.dibatalkan.delete(key);
    const janji = (async () => {
      try {
        const val = await loader();
        if (this.generasiClear === genAwal && !this.dibatalkan.has(key)) {
          this.set(key, val, ttlMsOverride);
        }
        return val;
      } finally {
        this.inflight.delete(key);
        this.dibatalkan.delete(key);
      }
    })();

    this.inflight.set(key, janji);
    return janji;
  }

  del(key: string): void {
    this.data.delete(key);
    if (this.inflight.has(key)) this.dibatalkan.add(key);
  }

  delPrefix(prefix: string): void {
    for (const k of this.data.keys()) {
      if (k.startsWith(prefix)) this.data.delete(k);
    }
    for (const k of this.inflight.keys()) {
      if (k.startsWith(prefix)) this.dibatalkan.add(k);
    }
  }

  clear(): void {
    this.generasiClear += 1;
    this.data.clear();
  }
}
