import { BadRequestException, type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TokenService } from '../src/modules/auth/token.service';

// Sama dengan validationPipe di src/main.ts (main.ts tidak bisa diimpor di Jest ESM karena memakai require.main).
const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: (errors) => new BadRequestException(errors.map((e) => ({
    field: e.property,
    message: Object.values(e.constraints ?? {}).join(', ') || 'Tidak valid',
  }))),
});

const token = (p: Partial<AccessTokenPayload>) =>
  new TokenService().signAccess({ sub: 'u-1', jenjang: ['SD'], roles: [], ...p }).token;

describe('modul rapor: gerbang akses transkrip nilai dan rapor resmi (tanpa database)', () => {
  let app: INestApplication;
  const siswa = token({ roles: [{ role: 'SISWA', jenjang: 'SD' }] });
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SD' }] });
  const rute = ['/api/v1/rapor/transkrip-saya', '/api/v1/rapor/transkrip-saya/pdf'];

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  it.each(rute)('%s tanpa token: 401', async (url) => {
    await request(app.getHttpServer()).get(url).set('X-Jenjang', 'SD').expect(401);
  });

  it.each(rute)('%s untuk GURU: 403 (hanya SISWA dan ORANG_TUA)', async (url) => {
    await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD').expect(403);
  });

  it('GET /rapor/transkrip-saya/pdf: id_semester bukan UUID = 400 dengan error pada field id_semester', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/rapor/transkrip-saya/pdf?id_semester=bukan-uuid')
      .set('Authorization', `Bearer ${siswa}`).set('X-Jenjang', 'SD').expect(400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(['id_semester']);
  });

  it('GET /rapor/transkrip-saya: id_siswa bukan UUID = 400 dengan error pada field id_siswa', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/rapor/transkrip-saya?id_siswa=123')
      .set('Authorization', `Bearer ${siswa}`).set('X-Jenjang', 'SD').expect(400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(['id_siswa']);
  });

  // UUID v4 yang sah: ParseUUIDPipe menolak 1111...-1111 (digit versi dan varian tidak sah).
  const idSiswa = '3f2b8c1e-5d4a-4e7b-9c3d-2a1b0c9d8e7f';
  const idSemester = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d';

  it('GET /rapor/:id_siswa/pdf untuk SISWA: 403 dengan arahan ke Transkrip Nilai, sebelum menyentuh database', async () => {
    const res = await request(app.getHttpServer()).get(`/api/v1/rapor/${idSiswa}/pdf?id_semester=${idSemester}`)
      .set('Authorization', `Bearer ${siswa}`).set('X-Jenjang', 'SD').expect(403);
    expect(res.body.message).toMatch(/Transkrip Nilai/);
  });

  it('GET /rapor/:id_siswa/pdf untuk GURU: 403 dari gerbang peran; tanpa token 401', async () => {
    const url = `/api/v1/rapor/${idSiswa}/pdf?id_semester=${idSemester}`;
    await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD').expect(403);
    await request(app.getHttpServer()).get(url).set('X-Jenjang', 'SD').expect(401);
  });
});
