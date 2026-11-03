import { ok, paged } from './api-result';

describe('ApiResult', () => {
  it('paged menghitung total_pages dengan pembulatan ke atas', () => {
    expect(paged([1, 2], 1, 20, 41).meta).toEqual({ page: 1, limit: 20, total: 41, total_pages: 3 });
  });

  it('ok memakai pesan bawaan OK dan tanpa meta', () => {
    const r = ok({ id: 1 });
    expect(r.message).toBe('OK');
    expect(r.meta).toBeNull();
  });
});
