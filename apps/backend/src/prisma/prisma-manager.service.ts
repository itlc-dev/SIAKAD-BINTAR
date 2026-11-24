import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import { PrismaClient as JenjangClient } from '../generated/jenjang';
import { PrismaClient as YayasanClient } from '../generated/yayasan';
import { bacaUkuranPool, normalisasiHostLokal } from './db-url';

// Anggaran koneksi bawaan: 4 worker PM2 x (6 x 3 + 5) = 92. Pada Dedicated DB 4 GB (max_connections 180),
// DB_POOL_JENJANG (mis. 5) dan DB_POOL_YAYASAN (mis. 6) bisa dinaikkan lewat env untuk meredam P2028 (BUG-048).
const POOL_JENJANG_BAWAAN = 3;
const POOL_YAYASAN_BAWAAN = 5;

function urlFor(schema: string, limit: number): string {
  const url = new URL(normalisasiHostLokal(process.env.DATABASE_URL!));
  url.searchParams.set('schema', schema);
  url.searchParams.set('connection_limit', String(limit));
  return url.toString();
}

@Injectable()
export class PrismaManager implements OnModuleDestroy {
  private readonly poolJenjang = bacaUkuranPool(process.env.DB_POOL_JENJANG, POOL_JENJANG_BAWAAN, 20);
  readonly yayasan = new YayasanClient({
    datasourceUrl: urlFor('schema_yayasan', bacaUkuranPool(process.env.DB_POOL_YAYASAN, POOL_YAYASAN_BAWAAN, 30)),
  });
  private readonly clients = new Map<Jenjang, JenjangClient>();

  /** Akses eksplisit, untuk scheduler dan agregasi lintas jenjang. Untuk request biasa pakai TenantPrisma. */
  jenjang(jenjang: Jenjang): JenjangClient {
    let client = this.clients.get(jenjang);
    if (!client) {
      client = new JenjangClient({ datasourceUrl: urlFor(`schema_${jenjang.toLowerCase()}`, this.poolJenjang) });
      this.clients.set(jenjang, client);
    }
    return client;
  }

  async onModuleDestroy() {
    await Promise.all([this.yayasan.$disconnect(), ...[...this.clients.values()].map((c) => c.$disconnect())]);
  }
}
