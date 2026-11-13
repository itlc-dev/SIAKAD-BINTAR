import { StreamableFile } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { ok, paged, ResponseInterceptor } from './api-result';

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

describe('ResponseInterceptor', () => {
  const lewat = (nilai: unknown) => lastValueFrom(new ResponseInterceptor().intercept({} as never, { handle: () => of(nilai) }));

  it('hasil biasa dibungkus envelope; ApiResult membawa pesan dan meta', async () => {
    expect(await lewat({ a: 1 })).toEqual({ success: true, message: 'OK', data: { a: 1 }, meta: null, errors: null });
    expect(await lewat(paged([1], 1, 20, 1))).toMatchObject({ message: 'OK', meta: { total: 1 } });
  });

  it('unduhan berkas (StreamableFile) dikirim apa adanya, tidak dibungkus JSON', async () => {
    const berkas = new StreamableFile(Buffer.from('x'));
    expect(await lewat(berkas)).toBe(berkas);
  });
});
