import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Kerangka aplikasi (tanpa database)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('menolak header X-Jenjang yang tidak valid dengan envelope 400', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/apa-saja').set('X-Jenjang', 'XX').expect(400);
    expect(res.body).toEqual({ success: false, message: 'Header X-Jenjang tidak valid', data: null, meta: null, errors: null });
  });

  it('menjawab route yang tidak ada dengan envelope 404', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/tidak-ada').set('X-Jenjang', 'SD').expect(404);
    expect(res.body).toMatchObject({ success: false, data: null });
  });
});
