import { Injectable } from '@nestjs/common';
import { LoginRateLimiter } from '../auth/login-rate-limiter';

/**
 * Pembatas untuk endpoint PPDB publik (daftar, lacak, unggah berkas). Memakai mekanisme jendela geser yang sama dengan login
 * tetapi instance dan batas sendiri, supaya lalu lintas PPDB tidak menghabiskan jatah login. Keterbatasan sama: di memori
 * per proses (lihat LoginRateLimiter); ganti ke Redis bersama BullMQ tanpa mengubah antarmuka `izinkan(kunci)`.
 */
@Injectable()
export class PpdbRateLimiter extends LoginRateLimiter {
  constructor() {
    super();
    this.maks = 20;
    this.jendelaMs = 60_000;
  }
}
