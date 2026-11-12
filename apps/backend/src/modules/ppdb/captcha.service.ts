import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

const URL_VERIFIKASI = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Verifikasi captcha Cloudflare Turnstile untuk formulir publik (PUB-03, GAP-12). Aktif hanya bila `TURNSTILE_SECRET_KEY` diisi.
 * Tanpa kunci:
 * - di laptop pengembang pemeriksaan dilewati dengan peringatan satu kali;
 * - di produksi (`NODE_ENV=production`) pendaftaran **ditolak 503** (fail-closed, BUG-014), karena pembatas laju di memori saja
 *   tidak cukup menahan pendaftaran palsu massal. Kunci sengaja tidak dimasukkan ke `WAJIB_PRODUKSI` (`config/env.ts`):
 *   PPDB sedang DIKUNCI (`SCOPE.md` §3), jadi server produksi tetap harus bisa boot tanpa widget Turnstile.
 */
@Injectable()
export class CaptchaService {
  private readonly log = new Logger(CaptchaService.name);
  private sudahPeringatan = false;

  /** Dapat diganti di test. Timeout 5 detik supaya Cloudflare yang lambat tidak menahan worker. */
  fetcher: typeof fetch = (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5000) });
  kunci: () => string | undefined = () => process.env.TURNSTILE_SECRET_KEY?.trim() || undefined;
  produksi: () => boolean = () => process.env.NODE_ENV === 'production';

  async verifikasi(token: string | undefined, ip: string | undefined): Promise<void> {
    const secret = this.kunci();
    if (!secret) {
      const produksi = this.produksi();
      if (!this.sudahPeringatan) {
        this.sudahPeringatan = true;
        if (produksi) this.log.error('TURNSTILE_SECRET_KEY kosong di produksi: pendaftaran PPDB publik ditolak sampai kunci diisi');
        else this.log.warn('TURNSTILE_SECRET_KEY kosong: captcha PPDB dilewati (hanya untuk pengembangan)');
      }
      if (produksi) throw new ServiceUnavailableException('Pendaftaran sedang tidak tersedia: captcha belum dikonfigurasi di server');
      return;
    }
    if (!token) throw new BadRequestException('Captcha wajib diselesaikan');
    let hasil: { success?: boolean };
    try {
      const body = new URLSearchParams({ secret, response: token });
      if (ip) body.set('remoteip', ip);
      const res = await this.fetcher(URL_VERIFIKASI, { method: 'POST', body });
      if (!res.ok) throw new Error(`Turnstile HTTP ${res.status}`);
      hasil = (await res.json()) as { success?: boolean };
    } catch (e) {
      // Gagal menghubungi penyedia captcha = layanan tidak tersedia, bukan pendaftar yang salah.
      this.log.error(`Verifikasi captcha gagal: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Verifikasi captcha sedang tidak tersedia, coba lagi sebentar');
    }
    if (hasil.success !== true) throw new BadRequestException('Captcha tidak valid, ulangi');
  }
}
