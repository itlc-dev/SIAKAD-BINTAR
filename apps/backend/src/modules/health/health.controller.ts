import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope } from '../../common/swagger';
import { Public } from '../../common/guards/access';
import { PrismaManager } from '../../prisma/prisma-manager.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly manager: PrismaManager) {}

  @ApiOperation({
    summary: 'Cek hidup API dan koneksi database yayasan',
    description: 'SQL: SELECT 1 pada schema_yayasan. Publik, tanpa X-Jenjang. Galat 503 bila database tidak terjangkau.',
  })
  @ApiEnvelope({ description: 'API dan database hidup. data: { status: "up" }' })
  @Public()
  @Get()
  async check() {
    await this.manager.yayasan.$queryRaw`SELECT 1`;
    return { status: 'up' };
  }
}
