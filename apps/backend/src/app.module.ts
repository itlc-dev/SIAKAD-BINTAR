import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ResponseInterceptor } from './common/api-result';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JenjangMiddleware } from './common/middleware/jenjang.middleware';
import { PrismaModule } from './prisma/prisma.module';

// TODO (H3, gate G1): tambahkan { provide: APP_GUARD, useClass: JwtAuthGuard }, JenjangScopeGuard, RolesGuard
// begitu AuthModule ada. Urutan APP_GUARD menentukan urutan eksekusi (CLAUDE.md §3.1).
// Tanpa JwtAuthGuard, JenjangScopeGuard/RolesGuard akan membaca `request.user` yang undefined,
// jadi ketiganya dipasang bersamaan, bukan satu-satu.
@Module({
  imports: [PrismaModule],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(JenjangMiddleware).forRoutes('*');
  }
}
