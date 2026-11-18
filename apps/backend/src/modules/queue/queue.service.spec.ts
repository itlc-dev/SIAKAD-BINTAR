import { ServiceUnavailableException } from '@nestjs/common';
import type { Queue, QueueOptions } from 'bullmq';
import { ANTREAN_PDF_RENDER, opsiRedis, QueueService } from './queue.service';

describe('opsiRedis', () => {
  it('mengurai host, port, sandi, dan db', () => {
    expect(opsiRedis('redis://localhost:6379')).toEqual({ host: 'localhost', port: 6379, db: 0 });
    expect(opsiRedis('redis://:rahasia%21@redis.dalam:6380/2')).toEqual({ host: 'redis.dalam', port: 6380, password: 'rahasia!', db: 2 });
    expect(opsiRedis('rediss://u:p@h')).toMatchObject({ host: 'h', port: 6379, username: 'u', password: 'p', tls: {} });
  });
  it('menolak URL kosong atau bukan redis', () => {
    expect(opsiRedis(undefined)).toBeNull();
    expect(opsiRedis('  ')).toBeNull();
    expect(opsiRedis('http://x')).toBeNull();
    expect(opsiRedis('bukan url')).toBeNull();
  });
});

/** QueueService dengan antrean tiruan: tidak membuka koneksi Redis. Jest di repo ini berjalan ESM, jadi perekam ditulis manual. */
class QueueServiceUji extends QueueService {
  readonly dibuat: { nama: string; opsi: QueueOptions }[] = [];
  readonly ditambah: unknown[][] = [];
  ditutup = 0;
  protected override buatAntrean(nama: string, opsi: QueueOptions): Queue {
    this.dibuat.push({ nama, opsi });
    return {
      add: async (...a: unknown[]) => { this.ditambah.push(a); },
      close: async () => { this.ditutup += 1; },
      on: () => undefined,
    } as unknown as Queue;
  }
}

describe('QueueService', () => {
  const lama = process.env.REDIS_URL;
  afterEach(() => {
    if (lama === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = lama;
  });

  it('mengirim job pdf-render dengan jobId = id storage, attempts 3, dan membersihkan job selesai', async () => {
    process.env.REDIS_URL = 'redis://localhost:6379';
    const svc = new QueueServiceUji();
    await svc.enqueuePdfRender('id-sto', { html: '<p>x</p>' });
    expect(svc.dibuat).toHaveLength(1);
    expect(svc.dibuat[0]!.nama).toBe(ANTREAN_PDF_RENDER);
    expect(svc.dibuat[0]!.opsi.defaultJobOptions).toMatchObject({ attempts: 3, removeOnComplete: true, removeOnFail: { age: 604800 } });
    expect(svc.ditambah[0]).toEqual(['render', { html: '<p>x</p>' }, { jobId: 'id-sto' }]);
    await svc.enqueuePdfRender('id-lain', {});
    expect(svc.dibuat).toHaveLength(1); // antrean dipakai ulang
    await svc.onModuleDestroy();
    expect(svc.ditutup).toBe(1);
  });

  it('menjawab 503 bila REDIS_URL kosong, tanpa membuat antrean', async () => {
    process.env.REDIS_URL = '';
    const svc = new QueueServiceUji();
    await expect(svc.enqueuePdfRender('x', {})).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(svc.dibuat).toHaveLength(0);
  });
});

describe('QueueService.kirimUlangPdfRender (BUG-032)', () => {
  const lama = process.env.REDIS_URL;
  afterEach(() => {
    if (lama === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = lama;
  });

  class Uji extends QueueService {
    ditambah: unknown[][] = [];
    dihapus = 0;
    constructor(private readonly jobLama: { state: string } | null) { super(); }
    protected override buatAntrean(): Queue {
      return {
        add: async (...a: unknown[]) => { this.ditambah.push(a); },
        getJob: async () => (this.jobLama ? { getState: async () => this.jobLama!.state, remove: async () => { this.dihapus += 1; } } : undefined),
        close: async () => undefined,
        on: () => undefined,
      } as unknown as Queue;
    }
  }

  it('job tidak ada: dikirim dengan jobId = id_storage', async () => {
    process.env.REDIS_URL = 'redis://localhost:6379';
    const q = new Uji(null);
    expect(await q.kirimUlangPdfRender('s-1', { html: 'x' })).toBe('dikirim');
    expect(q.ditambah[0]).toEqual(['render', { html: 'x' }, { jobId: 's-1' }]);
  });

  it('job lama gagal permanen: dihapus dulu supaya jobId bisa dipakai lagi, lalu dikirim', async () => {
    process.env.REDIS_URL = 'redis://localhost:6379';
    const q = new Uji({ state: 'failed' });
    expect(await q.kirimUlangPdfRender('s-1', {})).toBe('dikirim');
    expect(q.dihapus).toBe(1);
    expect(q.ditambah).toHaveLength(1);
  });

  it.each(['waiting', 'active', 'delayed'])('job masih %s: tidak dikirim ganda', async (state) => {
    process.env.REDIS_URL = 'redis://localhost:6379';
    const q = new Uji({ state });
    expect(await q.kirimUlangPdfRender('s-1', {})).toBe('masih-antre');
    expect(q.ditambah).toHaveLength(0);
    expect(q.dihapus).toBe(0);
  });

  it('jadwalkan tanpa REDIS_URL: dilewati, tidak melempar', async () => {
    delete process.env.REDIS_URL;
    await expect(new Uji(null).jadwalkan('x', 60_000, async () => undefined)).resolves.toBeUndefined();
  });
});
