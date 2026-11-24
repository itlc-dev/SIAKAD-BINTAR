import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { getCmsEnv } from './config/env';

export const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: (errors) =>
    new BadRequestException(
      errors.map((e) => ({
        field: e.property,
        message: Object.values(e.constraints ?? {}).join(', ') || 'Tidak valid',
      })),
    ),
});

export async function bootstrap(): Promise<void> {
  const env = getCmsEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.set('trust proxy', 1);
  app.enableCors({
    origin: env.corsOrigins,
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 600,
  });

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(validationPipe);

  // Sajikan berkas unggahan & pratinjau situs statis untuk dev (di produksi disajikan langsung oleh Nginx).
  app.useStaticAssets(env.uploadDir, { prefix: '/uploads/' });
  app.useStaticAssets(env.staticOutDir, { prefix: '/site/' });

  if (env.nodeEnv !== 'production') {
    const docCfg = new DocumentBuilder()
      .setTitle('CMS Landing Page Bina Taruna API')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const doc = SwaggerModule.createDocument(app, docCfg);
    SwaggerModule.setup('api/docs', app, doc);
  }

  app.enableShutdownHooks();
  await app.listen(env.port);
}

if (require.main === module) {
  void bootstrap();
}
