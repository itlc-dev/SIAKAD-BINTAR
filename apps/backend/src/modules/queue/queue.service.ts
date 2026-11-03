import { Injectable, NotImplementedException } from '@nestjs/common';

/**
 * ANTARMUKA FINAL, ISI MENYUSUL (LP-07). Producer BullMQ, dikerjakan Yosua di H10. Aturan dari DEPLOYMENT.md §2:
 * koneksi dari REDIS_URL, `removeOnComplete: true`, `removeOnFail: { age: 604800 }`. Job dikirim SETELAH commit,
 * dan jangan `await` queue di dalam $transaction. Jadwal berulang pakai `upsertJobScheduler`, bukan @Cron.
 */
@Injectable()
export class QueueService {
  /** Antrean `pdf-render`, `jobId = idStorage`, `attempts: 3` (API_AND_DB_LOGIC.md §4.3). */
  enqueuePdfRender(_idStorage: string, _payload: Record<string, unknown>): Promise<void> {
    throw new NotImplementedException('QueueService belum diimplementasikan (H10)');
  }
}
