const KODE_ULANG = new Set(['40001', '40P01']); // serialization_failure, deadlock_detected

interface RetryError {
  code?: string;
  message?: string;
  meta?: { code?: string };
}

export interface RetryOpsi {
  tunggu?: (ms: number) => Promise<void>;
  acak?: () => number;
}

const defaultTunggu = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function bisaDiulang(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false;
  const err = e as RetryError;
  if (err.code === 'P2034') return true;
  const sqlState = err.meta?.code ?? err.message?.match(/\bcode:\s*"([0-9A-Z]{5})"/)?.[1];
  return Boolean(sqlState && KODE_ULANG.has(sqlState));
}

/**
 * Jalankan fungsi transaksi dalam `denganRetry` (`API_AND_DB_LOGIC.md` §6.2 / `spesifikasi-msbd/06` §2):
 * mengulang maksimal `maks` kali (default 3) dengan exponential backoff + jitter untuk galat serialisasi (`P2034` / `40001`)
 * dan deadlock (`40P01`). Galat lain langsung diteruskan; setelah percobaan habis, galat terakhir dilempar ke `AllExceptionsFilter` (409).
 */
export async function denganRetry<T>(jalankan: () => Promise<T>, maks = 3, opsi: RetryOpsi = {}): Promise<T> {
  const tunggu = opsi.tunggu ?? defaultTunggu;
  const acak = opsi.acak ?? Math.random;
  for (let percobaan = 1; ; percobaan++) {
    try {
      return await jalankan();
    } catch (e) {
      if (!bisaDiulang(e) || percobaan >= maks) throw e;
      await tunggu(20 * 2 ** percobaan + acak() * 30);
    }
  }
}
