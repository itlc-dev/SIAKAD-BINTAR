import { describe, expect, it } from 'vitest';
import { buatIdempotencyKey, buatPenyimpanKey, HEADER_IDEMPOTENCY, opsiIdempotency } from './idempotency';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('buatIdempotencyKey', () => {
  it('menghasilkan UUID v4 yang berbeda setiap kali', () => {
    const a = buatIdempotencyKey();
    const b = buatIdempotencyKey();
    expect(a).toMatch(UUID_V4);
    expect(b).toMatch(UUID_V4);
    expect(a).not.toBe(b);
  });

  it('memakai cadangan bila crypto.randomUUID tidak tersedia (konteks tidak aman)', () => {
    const asli = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      expect(buatIdempotencyKey()).toMatch(UUID_V4);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: asli, configurable: true });
    }
  });
});

describe('buatPenyimpanKey', () => {
  it('key yang sama dikembalikan untuk percobaan ulang', () => {
    const p = buatPenyimpanKey();
    expect(p.ambil()).toBe(p.ambil());
  });

  it('ganti() membuat key baru pada pengambilan berikutnya', () => {
    let n = 0;
    const p = buatPenyimpanKey(() => `k${++n}`);
    expect(p.ambil()).toBe('k1');
    expect(p.ambil()).toBe('k1');
    p.ganti();
    expect(p.ambil()).toBe('k2');
  });

  it('key baru baru dibuat saat dibutuhkan, bukan saat ganti()', () => {
    let n = 0;
    const p = buatPenyimpanKey(() => `k${++n}`);
    p.ganti();
    p.ganti();
    expect(n).toBe(0);
  });
});

describe('opsiIdempotency', () => {
  it('memasang header Idempotency-Key', () => {
    expect(opsiIdempotency('abc')).toEqual({ headers: { [HEADER_IDEMPOTENCY]: 'abc' } });
    expect(HEADER_IDEMPOTENCY).toBe('Idempotency-Key');
  });
});
