import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { setupSwagger } from './common/swagger';
import { validateEnv } from './config/env';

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
  app.set('trust proxy', 1); // Tepat satu hop: Nginx VPS 1 (DEPLOYMENT.md §2 no. 4)
  app.enableCors({
    origin: process.env.CORS_ORIGINS?.split(',') ?? false,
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
