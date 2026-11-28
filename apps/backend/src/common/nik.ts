import { ServiceUnavailableException } from '@nestjs/common';

/** Kunci enkripsi dan HMAC NIK dari environment server (`NIK_ENCRYPTION_KEY`, `NIK_HMAC_KEY`). */
export function kunciNik(env: NodeJS.ProcessEnv = process.env): { enkripsi: string; hmac: string } {
  const enkripsi = env.NIK_ENCRYPTION_KEY?.trim();
  const hmac = env.NIK_HMAC_KEY?.trim();
  if (!enkripsi || !hmac) {
    throw new ServiceUnavailableException('Penyimpanan NIK belum dikonfigurasi (NIK_ENCRYPTION_KEY, NIK_HMAC_KEY)');
  }
  return { enkripsi, hmac };
}

/** Samarkan NIK untuk tampilan daftar/konfirmasi, mis. `1271010101010001` -> `1271********0001`. */
export function samarkanNik(nik: string): string {
  const bersih = nik.trim();
  if (bersih.length <= 8) return '*'.repeat(bersih.length);
  return `${bersih.slice(0, 4)}${'*'.repeat(bersih.length - 8)}${bersih.slice(-4)}`;
}
