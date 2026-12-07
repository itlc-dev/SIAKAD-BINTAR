import { Injectable, Logger, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { Queue, Worker, type ConnectionOptions, type Job, type QueueOptions, type WorkerOptions } from 'bullmq';

export const ANTREAN_PDF_RENDER = 'pdf-render';
/** Antrean job berulang backend (BUG-032). Jadwal dibuat dengan `upsertJobScheduler`, bukan `@Cron` (CLAUDE.md §4). */
export const ANTREAN_TERJADWAL = 'terjadwal';

/** Status job yang masih akan diproses: jangan dikirim ulang. */
const MASIH_ANTRE = ['waiting', 'active', 'delayed', 'prioritized', 'waiting-children'];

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
  private terjadwal: Queue | null = null;
  private pekerja: Worker | null = null;
  private readonly tugas = new Map<string, () => Promise<unknown>>();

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

  protected buatPekerja(nama: string, proses: (job: Job) => Promise<unknown>, opsi: WorkerOptions): Worker {
    return new Worker(nama, proses, opsi);
  }

  /** Antrean `pdf-render`, `jobId = idStorage` (job yang sama tidak ganda), `attempts: 3` (API_AND_DB_LOGIC.md §4.3). */
  async enqueuePdfRender(idStorage: string, payload: Record<string, unknown>): Promise<void> {
    await this.antreanPdf().add('render', payload, { jobId: idStorage });
  }

  /**
   * Kirim ulang job `pdf-render` untuk objek yang masih PENDING (BUG-032). `jobId = idStorage` mencegah duplikasi, jadi job lama yang
   * sudah gagal permanen (`failed`) atau selesai harus dihapus dulu supaya id-nya bisa dipakai lagi. Job yang masih menunggu atau
   * sedang diproses dibiarkan.
   */
  async kirimUlangPdfRender(idStorage: string, payload: Record<string, unknown>): Promise<'dikirim' | 'masih-antre'> {
    const antrean = this.antreanPdf();
    const lama = await antrean.getJob(idStorage);
    if (lama) {
      if (MASIH_ANTRE.includes(await lama.getState())) return 'masih-antre';
      await lama.remove();
    }
    await antrean.add('render', payload, { jobId: idStorage });
    return 'dikirim';
  }

  /**
   * Job berulang tiap `setiapMs` (BUG-032). `upsertJobScheduler` membuat SATU jadwal di Redis untuk semua worker PM2, dan tiap tick
   * diambil satu worker saja, jadi tidak berjalan ganda seperti `@Cron`. Tanpa REDIS_URL jadwal dilewati dengan peringatan.
   */
  async jadwalkan(nama: string, setiapMs: number, kerja: () => Promise<unknown>): Promise<void> {
    const connection = opsiRedis(process.env.REDIS_URL);
    if (!connection) {
      this.log.warn(`REDIS_URL kosong: job berulang ${nama} tidak dijadwalkan`);
      return;
    }
    this.tugas.set(nama, kerja);
    if (!this.terjadwal) {
      this.terjadwal = this.buatAntrean(ANTREAN_TERJADWAL, { connection, defaultJobOptions: { removeOnComplete: true, removeOnFail: { age: 86400 } } });
      this.terjadwal.on('error', (e) => this.log.error(`Antrean ${ANTREAN_TERJADWAL}: ${e.message}`));
    }
    await this.terjadwal.upsertJobScheduler(nama, { every: setiapMs }, { name: nama });
    if (!this.pekerja) {
      this.pekerja = this.buatPekerja(ANTREAN_TERJADWAL, async (job) => {
        const f = this.tugas.get(job.name);
        return f ? f() : undefined;
      }, { connection, concurrency: 1 });
      this.pekerja.on('error', (e) => this.log.error(`Antrean ${ANTREAN_TERJADWAL}: ${e.message}`));
      this.pekerja.on('failed', (job, e) => this.log.error(`Job ${job?.name ?? '?'} gagal: ${e.message}`));
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pekerja?.close();
    await this.terjadwal?.close();
    await this.pdf?.close();
    this.pekerja = null;
    this.terjadwal = null;
    this.pdf = null;
  }
}
