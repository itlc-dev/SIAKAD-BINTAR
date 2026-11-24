import { Worker } from 'bullmq';
import puppeteer from 'puppeteer';
import { ANTREAN_PDF_RENDER, jobSah, opsiRedis } from './koneksi';
import { kirimPdf } from './kirim';
import { cariPeramban } from './peramban';
import { renderPdf } from './render';
import { bacaAngkaEnv, SiklusPeramban } from './siklus-peramban';

/**
 * pdf-worker (Node App): konsumer BullMQ antrean `pdf-render` + Puppeteer. TANPA akses database dan tanpa rahasia HMAC:
 * HTML (QR sudah tertanam) datang dari backend, PDF dikirim balik ke endpoint internal backend (API_AND_DB_LOGIC.md §4.3, USL-018).
 * Percobaan ulang ditangani BullMQ (`attempts: 3`, backoff eksponensial, diatur producer di QueueService).
 */
const log = (pesan: string) => console.log(`[pdf-worker ${new Date().toISOString()}] ${pesan}`);

function env(nama: string): string {
  const v = process.env[nama]?.trim();
  if (!v) {
    console.error(`${nama} belum diisi (.env). Lihat .env.example.`);
    process.exit(1);
  }
  return v;
}

const connection = opsiRedis(env('REDIS_URL'));
if (!connection) {
  console.error('REDIS_URL tidak sah (bentuk: redis://[:sandi@]host[:port][/db])');
  process.exit(1);
}
const backendUrl = process.env.PDF_BACKEND_URL?.trim() || 'http://localhost:3000';
const token = env('PDF_WORKER_TOKEN');
const concurrency = bacaAngkaEnv(process.env.PDF_CONCURRENCY, 2, 1, 4);
const maksJobPerBrowser = bacaAngkaEnv(process.env.PDF_BROWSER_MAX_JOBS, 200, 0, 10_000);

const siklus = new SiklusPeramban(
  () =>
    puppeteer.launch({
      headless: true,
      executablePath: cariPeramban(process.env.PUPPETEER_EXECUTABLE_PATH),
      // --no-sandbox hanya bila dijalankan sebagai root di kontainer; di host biasa sandbox Chromium tetap aktif.
      args: process.getuid?.() === 0 ? ['--no-sandbox', '--disable-setuid-sandbox'] : [],
    }),
  maksJobPerBrowser,
  log,
);

const worker = new Worker(
  ANTREAN_PDF_RENDER,
  async (job) => {
    if (!jobSah(job.data)) throw new Error(`Job ${job.id} tidak sah (id_storage atau html salah bentuk)`);
    const { id_storage: idStorage, nama_berkas: nama } = job.data;
    log(`render ${nama} (${idStorage}), percobaan ${job.attemptsMade + 1}`);
    const pdf = await siklus.pakai((b) => renderPdf(b, job.data.html));
    const hasil = await kirimPdf(backendUrl, token, idStorage, pdf);
    log(`selesai ${nama}: ${hasil}, ${pdf.length} byte`);
  },
  { connection, concurrency },
);

worker.on('failed', (job, e) => log(`GAGAL job ${job?.id ?? '?'} (percobaan ${job?.attemptsMade ?? 0}): ${e.message}`));
worker.on('error', (e) => log(`galat worker: ${e.message}`));
log(`siap: antrean ${ANTREAN_PDF_RENDER}, backend ${backendUrl}, concurrency=${concurrency}, recycle=${maksJobPerBrowser}`);

async function berhenti(sinyal: string) {
  log(`${sinyal}: berhenti`);
  await worker.close();
  await siklus.tutupSemua();
  process.exit(0);
}
process.on('SIGTERM', () => void berhenti('SIGTERM'));
process.on('SIGINT', () => void berhenti('SIGINT'));
