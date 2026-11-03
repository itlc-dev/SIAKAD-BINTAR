import { Global, Module } from '@nestjs/common';
import { PrismaManager } from './prisma-manager.service';
import { TenantPrisma } from './tenant-prisma.service';

@Global()
@Module({ providers: [PrismaManager, TenantPrisma], exports: [PrismaManager, TenantPrisma] })
export class PrismaModule {}
