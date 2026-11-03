import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/guards/access';
import { PrismaManager } from '../../prisma/prisma-manager.service';

@Controller('health')
export class HealthController {
  constructor(private readonly manager: PrismaManager) {}

  @Public()
  @Get()
  async check() {
    await this.manager.yayasan.$queryRaw`SELECT 1`;
    return { status: 'up' };
  }
}
