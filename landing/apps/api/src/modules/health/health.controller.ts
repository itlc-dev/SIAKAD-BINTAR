import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Controller, Get } from '@nestjs/common';
import { ok } from '../../common/api-result';
import { Public } from '../../common/guards/auth.guard';
import { getCmsEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async check() {
    const env = getCmsEnv();
    await this.prisma.$queryRaw`SELECT 1`;
    const terakhir = await this.prisma.riwayatPublikasi.findFirst({
      orderBy: { created_at: 'desc' },
      select: { status: true, jumlah_halaman: true, created_at: true },
    });
    return ok({
      status: 'ok',
      db: 'terhubung',
      situs_terbangun: existsSync(join(env.staticOutDir, 'index.html')),
      publikasi_terakhir: terakhir,
    });
  }
}
