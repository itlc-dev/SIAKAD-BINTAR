import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ResponseInterceptor } from './common/api-result';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard, RolesGuard } from './common/guards/auth.guard';
import { AuthModule } from './modules/auth/auth.module';
import { FasilitasModule } from './modules/fasilitas/fasilitas.module';
import { HealthModule } from './modules/health/health.module';
import { MediaModule } from './modules/media/media.module';
import { PengaturanModule } from './modules/pengaturan/pengaturan.module';
import { PosModule } from './modules/pos/pos.module';
import { PrestasiModule } from './modules/prestasi/prestasi.module';
import { ProgramModule } from './modules/program/program.module';
import { PublikasiModule } from './modules/publikasi/publikasi.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    PengaturanModule,
    ProgramModule,
    PosModule,
    PrestasiModule,
    FasilitasModule,
    MediaModule,
    PublikasiModule,
    UsersModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
