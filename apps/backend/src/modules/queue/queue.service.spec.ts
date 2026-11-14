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
