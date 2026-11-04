import { Injectable } from '@nestjs/common';

/**
 * Jendela geser per kunci (IP + username): maksimal 5 percobaan login per menit.
 * KETERBATASAN: di memori per proses, jadi dengan 4 worker PM2 batas efektifnya sampai 20/menit per kunci.
 * API_AND_DB_LOGIC.md §1.2 meminta Redis. Ganti isi kelas ini saat ioredis masuk (bersama BullMQ, H10); antarmuka
 * `izinkan(kunci)` tidak berubah.
 */
@Injectable()
export class LoginRateLimiter {
  private readonly percobaan = new Map<string, number[]>();

  // Properti biasa (bukan parameter konstruktor) supaya Nest tidak mencoba menginjeksi Number/Function. Test mengubahnya langsung.
  maks = 5;
  jendelaMs = 60_000;
  sekarang: () => number = () => Date.now();

  /** true jika percobaan ini masih diizinkan. Setiap panggilan dihitung sebagai satu percobaan. */
  izinkan(kunci: string): boolean {
    const t = this.sekarang();
    const aktif = (this.percobaan.get(kunci) ?? []).filter((x) => t - x < this.jendelaMs);
    if (aktif.length >= this.maks) {
      this.percobaan.set(kunci, aktif);
      return false;
    }
    aktif.push(t);
    this.percobaan.set(kunci, aktif);
    if (this.percobaan.size > 10_000) this.bersihkan(t);
    return true;
  }

  private bersihkan(t: number) {
    for (const [k, v] of this.percobaan) if (v.every((x) => t - x >= this.jendelaMs)) this.percobaan.delete(k);
  }
}
