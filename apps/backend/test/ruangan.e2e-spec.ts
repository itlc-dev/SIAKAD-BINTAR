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

describe('/inventaris/ruangan: gerbang akses (tanpa database)', () => {
  let app: INestApplication;
  const url = '/api/v1/inventaris/ruangan';
  const tu = token({ roles: [{ role: 'STAF_TU', jenjang: 'SD' }] });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  it('tanpa token: 401 envelope', async () => {
    const res = await request(app.getHttpServer()).get(url).set('X-Jenjang', 'SD').expect(401);
    expect(res.body).toMatchObject({ success: false, data: null });
  });

  it('tanpa X-Jenjang: 403', async () => {
    const res = await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${tu}`).expect(403);
    expect(res.body.message).toBe('Header X-Jenjang wajib dikirim');
  });

  it('jenjang yang bukan hak user: 403 (X-Jenjang bukan bukti akses)', async () => {
    const res = await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${tu}`).set('X-Jenjang', 'SMKTR').expect(403);
    expect(res.body.message).toBe('Anda tidak memiliki akses ke jenjang ini');
  });

  it('role di luar TU dan AJ: 403 pada GET dan POST', async () => {
    const guru = token({ roles: [{ role: 'GURU', jenjang: 'SD' }] });
    await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD').expect(403);
    await request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD')
      .send({ kode_ruangan: 'A1', nama_ruangan: 'Kelas A1' }).expect(403);
  });

  it('STAF_TU jenjang lain tidak lolos walau header cocok dengan jenjang tujuan', async () => {
    const tuSmp = token({ jenjang: ['SMP'], roles: [{ role: 'STAF_TU', jenjang: 'SMP' }] });
    await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${tuSmp}`).set('X-Jenjang', 'SD').expect(403);
  });

  it('POST dengan badan tidak valid: 400 envelope dengan errors per field, tanpa menyentuh database', async () => {
    const res = await request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${tu}`).set('X-Jenjang', 'SD')
      .send({ kode_ruangan: '', nama_ruangan: 'x', kapasitas: -1 }).expect(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Validasi gagal');
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['kode_ruangan', 'kapasitas']));
  });
});
