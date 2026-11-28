import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { setupSwagger } from './common/swagger';
import { bacaCorsOrigins, validateEnv } from './config/env';

export const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: (errors) => new BadRequestException(errors.map((e) => ({
    field: e.property,
    message: Object.values(e.constraints ?? {}).join(', ') || 'Tidak valid',
  }))),
});

export async function bootstrap() {
  validateEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.set('trust proxy', 1); // Tepat satu hop: Nginx VPS Edge (real_ip_header CF-Connecting-IP diselesaikan di Nginx)
  app.enableCors({
    origin: bacaCorsOrigins(process.env.CORS_ORIGINS),
    credentials: true,
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Jenjang', 'Idempotency-Key'],
    maxAge: 600,
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(validationPipe);
  setupSwagger(app); // Hanya aktif bila NODE_ENV !== 'production'
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}

if (require.main === module) void bootstrap();
