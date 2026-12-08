import { Injectable, InternalServerErrorException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import type { Prisma } from '../generated/jenjang';
import type { Prisma as YayasanPrisma } from '../generated/yayasan';
import { PrismaManager } from './prisma-manager.service';
import { tenantStorage } from './tenant.context';

/** Singleton aman: jenjang dibaca dari AsyncLocalStorage, jadi tidak perlu Scope.REQUEST. */
@Injectable()
export class TenantPrisma {
  constructor(private readonly manager: PrismaManager) {}

  get jenjang(): Jenjang {
    // Fail-closed: lupa @JenjangScope() menghasilkan error, bukan akses tanpa pemeriksaan.
    const store = tenantStorage.getStore();
    if (!store?.verified) throw new InternalServerErrorException('Route ini belum memakai @JenjangScope()');
    return store.jenjang;
  }
  get db() {
    return this.manager.jenjang(this.jenjang);
  }
  get yayasan() {
    return this.manager.yayasan;
  }

  /**
   * Semua penulisan dan semua bacaan tabel ber-RLS WAJIB lewat sini (USL-005, `spesifikasi-msbd/08` §4).
   * Identitas aktor dipasang per transaksi dengan set_config(..., true), jadi tidak menempel di koneksi pool.
   */
  transaksi<T>(aktor: Aktor, fn: (tx: Prisma.TransactionClient) => Promise<T>,
               opsi?: { isolationLevel?: Prisma.TransactionIsolationLevel; timeout?: number }) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.actor_id', ${aktor.id}, true),
                                  set_config('app.actor_roles', ${aktor.roles.join(',')}, true),
                                  set_config('app.actor_ip', ${aktor.ip ?? ''}, true)`;
      return fn(tx);
    // maxWait 10 detik (bawaan Prisma 2 detik): koneksi baru yang lambat atau pool yang sedang ramai menunggu, bukan langsung P2028 (BUG-048).
    }, { maxWait: 10_000, ...opsi });
  }

  /** Transaksi eksplisit ke skema jenjang tertentu (khusus route yayasan non-@JenjangScope seperti PengaduanYayasan). */
  transaksiUntuk<T>(
    jenjang: Jenjang,
    aktor: Aktor,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    opsi?: { isolationLevel?: Prisma.TransactionIsolationLevel; timeout?: number },
  ) {
    return this.manager.jenjang(jenjang).$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.actor_id', ${aktor.id}, true),
                                  set_config('app.actor_roles', ${aktor.roles.join(',')}, true),
                                  set_config('app.actor_ip', ${aktor.ip ?? ''}, true)`;
      return fn(tx);
    }, { maxWait: 10_000, ...opsi });
  }

  /** Transaksi pada `schema_yayasan` dengan konteks aktor lokal agar trigger audit (`yayasan/35_audit.sql`) mencatat pelaku. */
  transaksiYayasan<T>(aktor: Aktor, fn: (tx: YayasanPrisma.TransactionClient) => Promise<T>,
                      opsi?: { isolationLevel?: YayasanPrisma.TransactionIsolationLevel; timeout?: number }) {
    return this.yayasan.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.actor_id', ${aktor.id}, true),
                                  set_config('app.actor_roles', ${aktor.roles.join(',')}, true),
                                  set_config('app.actor_ip', ${aktor.ip ?? ''}, true)`;
      return fn(tx);
    }, { maxWait: 10_000, ...opsi });
  }
}

/** Dibuat decorator @Aktor() dari AuthUser + req.ip. Role difilter ke jenjang aktif. Job memakai SYSTEM_USER_ID. */
export interface Aktor { id: string; roles: string[]; ip?: string }
