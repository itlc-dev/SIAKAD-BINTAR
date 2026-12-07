import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JENJANG_LIST, type Jenjang } from '@siakad/shared-types';
import { MemoryCache } from '../../common/cache';
import { Aktor } from '../../common/decorators/aktor.decorator';
import { Public, Roles } from '../../common/guards/access';
import { ApiEnvelope, SKEMA_BEARER } from '../../common/swagger';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { type Aktor as AktorDb, TenantPrisma } from '../../prisma/tenant-prisma.service';

export interface LockTungguItem {
  pid_menunggu: number;
  user_menunggu: string;
  lama_menunggu_ms: number;
  kueri_menunggu: string | null;
  pid_memblokir: number;
  kueri_memblokir: string | null;
  status_pemblokir: string | null;
}

@ApiTags('health')
@Controller('health')
export class HealthController {
  private readonly cache = new MemoryCache<{ status: string }>({ ttlMs: 2_000, maxEntries: 1 });

  constructor(
    private readonly manager: PrismaManager,
    private readonly tenant: TenantPrisma,
  ) {}

  @ApiOperation({
    summary: 'Cek hidup API dan koneksi database yayasan',
    description: 'SQL: SELECT 1 pada schema_yayasan. Publik, tanpa X-Jenjang. Galat 503 bila database tidak terjangkau.',
  })
  @ApiEnvelope({ description: 'API dan database hidup. data: { status: "up" }' })
  @Public()
  @Get()
  async check() {
    return this.cache.getOrLoad('db', async () => {
      try {
        await this.manager.yayasan.$queryRaw`SELECT 1`;
        return { status: 'up' };
      } catch {
        throw new ServiceUnavailableException('Database tidak terjangkau');
      }
    });
  }

  @ApiOperation({
    summary: 'GET /health/db',
    description: 'SQL: SELECT 1 (schema_yayasan dan 6 schema jenjang), schema_yayasan.v_lock_tunggu, schema_yayasan.fn_lock_tunggu. Pemantauan koneksi semua schema dan sesi lock tunggu (F4-12 / F5-14).',
  })
  @ApiBearerAuth(SKEMA_BEARER)
  @Roles('SUPER_ADMIN', 'DEVELOPER')
  @Get('db')
  async db(@Aktor() aktor: AktorDb) {
    let yayasan: 'up' | 'down' = 'up';
    try {
      await this.manager.yayasan.$queryRaw`SELECT 1`;
    } catch {
      yayasan = 'down';
    }

    const pasangan = await Promise.all(
      JENJANG_LIST.map(async (j): Promise<[Jenjang, 'up' | 'down']> => {
        try {
          await this.manager.jenjang(j).$queryRaw`SELECT 1`;
          return [j, 'up'];
        } catch {
          return [j, 'down'];
        }
      }),
    );
    const jenjang = Object.fromEntries(pasangan) as Record<Jenjang, 'up' | 'down'>;

    let lockTunggu: LockTungguItem[] = [];
    if (yayasan === 'up') {
      try {
        lockTunggu = await this.tenant.transaksiYayasan(aktor, (tx) =>
          tx.$queryRaw<LockTungguItem[]>`
            SELECT pid_menunggu, user_menunggu, lama_menunggu_ms, kueri_menunggu, pid_memblokir, kueri_memblokir, status_pemblokir
            FROM schema_yayasan.fn_lock_tunggu()`,
        );
      } catch {
        lockTunggu = [];
      }
    }

    const semuaUp = yayasan === 'up' && pasangan.every(([, s]) => s === 'up');
    return {
      status: semuaUp ? ('up' as const) : ('degraded' as const),
      yayasan,
      jenjang,
      lock_tunggu: lockTunggu,
    };
  }
}
