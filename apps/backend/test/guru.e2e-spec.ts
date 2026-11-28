import { BadRequestException, type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { paged } from '../src/common/api-result';
import { TokenService } from '../src/modules/auth/token.service';
import { GuruService } from '../src/modules/guru/guru.service';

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

describe('/guru, /staf, /pegawai: gerbang akses (tanpa database)', () => {
  let app: INestApplication;
  const tu = token({ roles: [{ role: 'STAF_TU', jenjang: 'SD' }] });
  const server = () => app.getHttpServer();

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
    (app.get(GuruService) as unknown as { direktori: unknown }).direktori = async () => paged([], 1, 20, 0);
  });
  afterAll(async () => app.close());

  it.each(['/api/v1/guru', '/api/v1/staf'])('%s tanpa token: 401', async (url) => {
    await request(server()).get(url).set('X-Jenjang', 'SD').expect(401);
  });

  it.each(['/api/v1/guru', '/api/v1/staf'])('%s tanpa X-Jenjang: 403', async (url) => {
    const res = await request(server()).get(url).set('Authorization', `Bearer ${tu}`).expect(403);
    expect(res.body.message).toBe('Header X-Jenjang wajib dikirim');
  });

  it.each(['/api/v1/guru', '/api/v1/staf'])('%s jenjang yang bukan hak user: 403', async (url) => {
    await request(server()).get(url).set('Authorization', `Bearer ${tu}`).set('X-Jenjang', 'SMKTR').expect(403);
  });

  it.each(['/api/v1/guru', '/api/v1/staf'])('%s role GURU, SISWA, dan KASIR ditolak 403 (GET dan POST)', async (url) => {
    for (const role of ['GURU', 'SISWA', 'KASIR'] as const) {
      const t = token({ roles: [{ role, jenjang: 'SD' }] });
      await request(server()).get(url).set('Authorization', `Bearer ${t}`).set('X-Jenjang', 'SD').expect(403);
      await request(server()).post(url).set('Authorization', `Bearer ${t}`).set('X-Jenjang', 'SD')
        .send({ password: 'rahasia123', nama_lengkap: 'X' }).expect(403);
    }
  });

  it('PATCH dan DELETE: id bukan UUID 400, role salah 403', async () => {
    await request(server()).patch('/api/v1/guru/bukan-uuid').set('Authorization', `Bearer ${tu}`).set('X-Jenjang', 'SD').send({}).expect(400);
    const guru = token({ roles: [{ role: 'GURU', jenjang: 'SD' }] });
    await request(server()).delete('/api/v1/staf/7f0b8f64-5f0e-4f6a-9b0e-3b8a7a3d2c11').set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD').expect(403);
  });

  it('POST badan tidak valid: 400 dengan errors per field, sebelum menyentuh database', async () => {
    const res = await request(server()).post('/api/v1/guru').set('Authorization', `Bearer ${tu}`).set('X-Jenjang', 'SD')
      .send({ password: 'pendek', nama_lengkap: '', tanggal_lahir: 'kemarin', jenis_kelamin: 'X' }).expect(400);
    expect(res.body.message).toBe('Validasi gagal');
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(
      expect.arrayContaining(['password', 'nama_lengkap', 'tanggal_lahir', 'jenis_kelamin']));
  });

  it('/pegawai/lintas-jenjang hanya SUPER_ADMIN: ADMIN_JENJANG 403, tanpa token 401', async () => {
    await request(server()).get('/api/v1/pegawai/lintas-jenjang').expect(401);
    const aj = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] });
    await request(server()).get('/api/v1/pegawai/lintas-jenjang').set('Authorization', `Bearer ${aj}`).expect(403);
  });

  it('GET /guru/direktori (F3-13 / R8): wajib auth & X-Jenjang, boleh dibaca civitas unit, tolak query tidak valid 400', async () => {
    await request(server()).get('/api/v1/guru/direktori').set('X-Jenjang', 'SD').expect(401);
    await request(server()).get('/api/v1/guru/direktori').set('Authorization', `Bearer ${tu}`).expect(403);
    await request(server()).get('/api/v1/guru/direktori').set('Authorization', `Bearer ${tu}`).set('X-Jenjang', 'SMKTR').expect(403);
    for (const role of ['GURU', 'SISWA', 'KASIR', 'STAF_TU', 'ORANG_TUA'] as const) {
      const t = token({ roles: [{ role, jenjang: 'SD' }] });
      const okRes = await request(server()).get('/api/v1/guru/direktori').set('Authorization', `Bearer ${t}`).set('X-Jenjang', 'SD').expect(200);
      expect(okRes.body).toMatchObject({ success: true, data: [], meta: { total: 0 } });
    }
    await request(server()).get('/api/v1/guru/direktori?jenis=LAIN').set('Authorization', `Bearer ${tu}`).set('X-Jenjang', 'SD').expect(400);
    await request(server()).get('/api/v1/guru/direktori?id_mata_pelajaran=bukan-uuid').set('Authorization', `Bearer ${tu}`).set('X-Jenjang', 'SD').expect(400);
  });
});
