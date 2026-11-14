import { Injectable, Logger, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { Queue, type ConnectionOptions, type QueueOptions } from 'bullmq';

export const ANTREAN_PDF_RENDER = 'pdf-render';

/** Isi job `pdf-render`: HTML rapor lengkap (QR sudah tertanam) yang dirender pdf-worker menjadi PDF. Worker tanpa akses DB dan tanpa rahasia HMAC. */
export interface PdfRenderJob {
  id_storage: string;
  jenjang: string;
  nama_berkas: string;
  html: string;
}

/** `redis://[:sandi@]host[:port][/db]` menjadi opsi koneksi BullMQ. Null bila URL kosong atau tidak sah. */
export function opsiRedis(url: string | undefined): ConnectionOptions | null {
  if (!url?.trim()) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'redis:' && u.protocol !== 'rediss:') return null;
  const db = u.pathname.length > 1 ? Number(u.pathname.slice(1)) : 0;
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : 6379,
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
    ...(u.username ? { username: decodeURIComponent(u.username) } : {}),
    ...(Number.isInteger(db) ? { db } : {}),
    ...(u.protocol === 'rediss:' ? { tls: {} } : {}),
  };
}

/**
 * Producer BullMQ (DEPLOYMENT.md §2): koneksi dari REDIS_URL, `removeOnComplete: true`, `removeOnFail: { age: 604800 }`.
 * Job dikirim SETELAH commit dan tidak pernah di-`await` di dalam `$transaction` (CLAUDE.md §7.3 no. 9). Antrean dibuat saat pertama
 * dipakai, jadi aplikasi tanpa Redis tetap hidup dan hanya pengirim job yang dijawab 503.
 */
@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly log = new Logger(QueueService.name);
  private pdf: Queue | null = null;

  private antreanPdf(): Queue {
    if (this.pdf) return this.pdf;
    const connection = opsiRedis(process.env.REDIS_URL);
    if (!connection) throw new ServiceUnavailableException('REDIS_URL belum diisi: antrean PDF tidak tersedia');
    this.pdf = this.buatAntrean(ANTREAN_PDF_RENDER, {
      connection,
      defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: true, removeOnFail: { age: 604800 } },
    });
    this.pdf.on('error', (e) => this.log.error(`Antrean ${ANTREAN_PDF_RENDER}: ${e.message}`));
    return this.pdf;
  }

  /** Dipisah supaya tes mengganti antrean tanpa Redis (Jest di repo ini berjalan ESM, jadi modul tidak bisa di-mock). */
  protected buatAntrean(nama: string, opsi: QueueOptions): Queue {
    return new Queue(nama, opsi);
  }

  /** Antrean `pdf-render`, `jobId = idStorage` (job yang sama tidak ganda), `attempts: 3` (API_AND_DB_LOGIC.md §4.3). */
  async enqueuePdfRender(idStorage: string, payload: Record<string, unknown>): Promise<void> {
    await this.antreanPdf().add('render', payload, { jobId: idStorage });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pdf?.close();
    this.pdf = null;
  }
}
