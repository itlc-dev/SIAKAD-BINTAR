import { Injectable } from '@nestjs/common';
import { PrismaManager } from '../../prisma/prisma-manager.service';

/** Lama hasil pemeriksaan disimpan per proses. Akun yang dicabut ditolak paling lambat sekian detik di worker PM2 lain (BUG-043). */
export const CACHE_STATUS_MS = 30_000;

export interface StatusAkun {
  /** `is_active` dan belum dihapus. */
  aktif: boolean;
  /** `activated_at` NULL: akun baru, atau sandinya baru direset admin (T2-05). */
  belumAktif: boolean;
}

/**
 * Status akun untuk `JwtAuthGuard` (BUG-043). Access token stateless berlaku 15 menit; tanpa pemeriksaan ini akun yang dinonaktifkan,
 * dihapus, atau direset masih bisa memakai token lamanya sampai kedaluwarsa. Hasil disimpan sebentar supaya tidak satu query per request.
 */
@Injectable()
export class StatusAkunService {
  private readonly cache = new Map<string, StatusAkun & { sampai: number }>();

  constructor(private readonly manager: PrismaManager) {}

  async status(idUser: string, sekarang = Date.now(), bolehBelumAktif = false): Promise<StatusAkun> {
    const c = this.cache.get(idUser);
    if (c) {
      if (c.sampai > sekarang && (!c.belumAktif || bolehBelumAktif)) {
        // Promosikan entri MRU agar akun yang aktif dipakai tidak ikut tereviksi saat penuh.
        this.cache.delete(idUser);
        this.cache.set(idUser, c);
        return c;
      }
      if (c.sampai <= sekarang) this.cache.delete(idUser);
    }
    const u = await this.manager.yayasan.user.findUnique({ where: { id: idUser }, select: { is_active: true, deleted_at: true, activated_at: true } });
    const s: StatusAkun = { aktif: !!u && u.is_active && u.deleted_at === null, belumAktif: !!u && u.activated_at === null };
    // Hanya status "aktif penuh" yang disimpan (atau ORANG_TUA bila diizinkan pemanggil). Status nonaktif/dihapus selalu dibaca ulang.
    if (s.aktif && (!s.belumAktif || bolehBelumAktif)) {
      if (this.cache.has(idUser)) {
        this.cache.delete(idUser);
      } else if (this.cache.size >= 10_000) {
        const tertua = this.cache.keys().next().value;
        if (tertua !== undefined) this.cache.delete(tertua);
      }
      this.cache.set(idUser, { ...s, sampai: sekarang + CACHE_STATUS_MS });
    } else {
      this.cache.delete(idUser);
    }
    return s;
  }

  /** Dipanggil setelah akun dinonaktifkan, dihapus, atau direset, supaya proses ini langsung menolak token lamanya. */
  lupakan(idUser: string): void {
    this.cache.delete(idUser);
  }
}
