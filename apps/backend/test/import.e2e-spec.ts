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

describe('/import/batch: gerbang akses (tanpa database)', () => {
  let app: INestApplication;
  const tu = token({ roles: [{ role: 'STAF_TU', jenjang: 'SD' }] });
  const server = () => app.getHttpServer();
  const url = '/api/v1/import/batch';
  const id = '7f0b8f64-5f0e-4f6a-9b0e-3b8a7a3d2c11';

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  it('tanpa token: 401; tanpa X-Jenjang: 403; jenjang bukan hak user: 403', async () => {
    await request(server()).post(`${url}?jenis=SISWA`).set('Content-Type', 'text/csv').send('a').set('X-Jenjang', 'SD').expect(401);
    await request(server()).post(`${url}?jenis=SISWA`).set('Authorization', `Bearer ${tu}`).set('Content-Type', 'text/csv').send('a').expect(403);
    await request(server()).get(`${url}/${id}`).set('Authorization', `Bearer ${tu}`).set('X-Jenjang', 'SMKTR').expect(403);
  });

  it('role GURU, SISWA, KASIR ditolak 403 pada semua route', async () => {
    for (const role of ['GURU', 'SISWA', 'KASIR'] as const) {
      const t = token({ roles: [{ role, jenjang: 'SD' }] });
      const h = { Authorization: `Bearer ${t}`, 'X-Jenjang': 'SD' };
      await request(server()).post(`${url}?jenis=SISWA`).set(h).set('Content-Type', 'text/csv').send('a').expect(403);
      await request(server()).get(`${url}/${id}`).set(h).expect(403);
      await request(server()).post(`${url}/${id}/terapkan`).set(h).expect(403);
    }
  });

  it('terapkan hanya ADMIN_JENJANG: STAF_TU 403', async () => {
    await request(server()).post(`${url}/${id}/terapkan`).set('Authorization', `Bearer ${tu}`).set('X-Jenjang', 'SD').expect(403);
  });

  it('unggah: jenis wajib/dikenal 400, bukan CSV 415, id bukan UUID 400', async () => {
    const h = { Authorization: `Bearer ${tu}`, 'X-Jenjang': 'SD' };
    const r1 = await request(server()).post(url).set(h).set('Content-Type', 'text/csv').send('a').expect(400);
    expect(r1.body.errors.map((e: { field: string }) => e.field)).toContain('jenis');
    await request(server()).post(`${url}?jenis=GURU`).set(h).set('Content-Type', 'text/csv').send('a').expect(400);
    const r2 = await request(server()).post(`${url}?jenis=SISWA`).set(h).send({ a: 1 }).expect(415);
    expect(r2.body.message).toMatch(/text\/csv/);
    await request(server()).get(`${url}/bukan-uuid`).set(h).expect(400);
  });

  it('SISWA_DAPODIK menuntut berkas .xlsx; SISWA tetap menuntut CSV (415 sebelum berkas dibaca)', async () => {
    const h = { Authorization: `Bearer ${tu}`, 'X-Jenjang': 'SD' };
    const salah = await request(server()).post(`${url}?jenis=SISWA_DAPODIK`).set(h).set('Content-Type', 'text/csv').send('a,b').expect(415);
    expect(salah.body.message).toMatch(/\.xlsx/);
    const xlsxUntukCsv = await request(server()).post(`${url}?jenis=SISWA`).set(h)
      .set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(Buffer.from('PK')).expect(415);
    expect(xlsxUntukCsv.body.message).toMatch(/text\/csv/);
  });

  it('gerbang akses impor Dapodik sama dengan impor CSV: GURU 403, jenjang bukan hak user 403', async () => {
    const guru = token({ roles: [{ role: 'GURU', jenjang: 'SD' }] });
    const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    await request(server()).post(`${url}?jenis=SISWA_DAPODIK`).set({ Authorization: `Bearer ${guru}`, 'X-Jenjang': 'SD' }).set('Content-Type', xlsx).send(Buffer.from('PK')).expect(403);
    await request(server()).post(`${url}?jenis=SISWA_DAPODIK`).set({ Authorization: `Bearer ${tu}`, 'X-Jenjang': 'SMKBM' }).set('Content-Type', xlsx).send(Buffer.from('PK')).expect(403);
  });
});
