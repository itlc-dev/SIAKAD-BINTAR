import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import { PrismaClient as JenjangClient } from '../generated/jenjang';
import { PrismaClient as YayasanClient } from '../generated/yayasan';
import { bacaUkuranPool, urlUntukSchema } from './db-url';

// Anggaran koneksi bawaan: tanpa PgBouncer tetap aman di bawah batas koneksi PostgreSQL;
// dengan PgBouncer (`?pgbouncer=true`), DB_POOL_JENJANG & DB_POOL_YAYASAN dapat dinaikkan (mis. 15/15)
// karena jumlah koneksi fisik ke PostgreSQL dibatasi di sisi PgBouncer.
const POOL_JENJANG_BAWAAN = 3;
const POOL_YAYASAN_BAWAAN = 5;

function urlFor(schema: string, limit: number): string {
  return urlUntukSchema(process.env.DATABASE_URL!, schema, limit);
}

@Injectable()
export class PrismaManager implements OnModuleDestroy {
  private readonly poolJenjang = bacaUkuranPool(process.env.DB_POOL_JENJANG, POOL_JENJANG_BAWAAN, 30);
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
