import { Injectable, InternalServerErrorException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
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
}
