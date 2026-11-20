import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import { PrismaClient as JenjangClient } from '../generated/jenjang';
import { PrismaClient as YayasanClient } from '../generated/yayasan';
import { normalisasiHostLokal } from './db-url';

// Anggaran koneksi: 4 worker PM2 x (5 x 3 + 5) = 80, di bawah max_connections 100.
const POOL_JENJANG = 3;
const POOL_YAYASAN = 5;

function urlFor(schema: string, limit: number): string {
  const url = new URL(normalisasiHostLokal(process.env.DATABASE_URL!));
  url.searchParams.set('schema', schema);
  url.searchParams.set('connection_limit', String(limit));
  return url.toString();
}

@Injectable()
export class PrismaManager implements OnModuleDestroy {
  readonly yayasan = new YayasanClient({ datasourceUrl: urlFor('schema_yayasan', POOL_YAYASAN) });
  private readonly clients = new Map<Jenjang, JenjangClient>();

  /** Akses eksplisit, untuk scheduler dan agregasi lintas jenjang. Untuk request biasa pakai TenantPrisma. */
  jenjang(jenjang: Jenjang): JenjangClient {
    let client = this.clients.get(jenjang);
    if (!client) {
      client = new JenjangClient({ datasourceUrl: urlFor(`schema_${jenjang.toLowerCase()}`, POOL_JENJANG) });
      this.clients.set(jenjang, client);
    }
    return client;
  }

  async onModuleDestroy() {
    await Promise.all([this.yayasan.$disconnect(), ...[...this.clients.values()].map((c) => c.$disconnect())]);
  }
}
