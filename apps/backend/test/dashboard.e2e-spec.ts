import { BadRequestException, type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ok } from '../src/common/api-result';
import { TokenService } from '../src/modules/auth/token.service';
import { DashboardService } from '../src/modules/siswa/dashboard.service';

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
  new TokenService().signAccess({ sub: 'u-1', jenjang: ['SMKTR'], roles: [], ...p }).token;

describe('/dashboard/jenjang: gerbang akses (tanpa database)', () => {
  let app: INestApplication;
  const url = '/api/v1/dashboard/jenjang';
  const server = () => app.getHttpServer();

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  it('tanpa token 401; tanpa X-Jenjang 403', async () => {
    await request(server()).get(url).set('X-Jenjang', 'SMKTR').expect(401);
    const aj = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SMKTR' }] });
    await request(server()).get(url).set('Authorization', `Bearer ${aj}`).expect(403);
  });

  it('dashboard satu sekolah tidak bisa dibuka dari sekolah lain: AJ SMKTR ke SMKBM 403', async () => {
    const aj = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SMKTR' }] });
    await request(server()).get(url).set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SMKBM').expect(403);
  });

  it.each(['GURU', 'WALI_KELAS', 'STAF_TU', 'KASIR', 'SISWA', 'ORANG_TUA'] as const)('role %s ditolak 403', async (role) => {
    const t = token({ roles: [{ role, jenjang: 'SMKTR' }] });
    await request(server()).get(url).set('Authorization', `Bearer ${t}`).set('X-Jenjang', 'SMKTR').expect(403);
  });
});

describe('/dashboard, /dashboard/guru, dan /dashboard/siswa: gerbang akses & DTO (tanpa database)', () => {
  let app: INestApplication;
  const server = () => app.getHttpServer();

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DashboardService)
      .useValue({
        ringkas: async () => ok({ tipe: 'GURU', data: {} }),
        jenjang: async () => ok({}),
        guru: async () => ok({}),
        siswa: async () => ok({}),
      })
      .compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  it('SISWA dan KASIR ditolak 403 di /dashboard/guru; GURU/WALI_KELAS lolos', async () => {
    const siswa = token({ roles: [{ role: 'SISWA', jenjang: 'SMKTR' }] });
    const kasir = token({ roles: [{ role: 'KASIR', jenjang: 'SMKTR' }] });
    const guru = token({ roles: [{ role: 'GURU', jenjang: 'SMKTR' }] });
    await request(server()).get('/api/v1/dashboard/guru').set({ Authorization: `Bearer ${siswa}`, 'X-Jenjang': 'SMKTR' }).expect(403);
    await request(server()).get('/api/v1/dashboard/guru').set({ Authorization: `Bearer ${kasir}`, 'X-Jenjang': 'SMKTR' }).expect(403);
    await request(server()).get('/api/v1/dashboard/guru').set({ Authorization: `Bearer ${guru}`, 'X-Jenjang': 'SMKTR' }).expect(200);
  });

  it('GURU ditolak 403 di /dashboard/siswa; SISWA lolos dan id_siswa non-UUID ditolak 400', async () => {
    const guru = token({ roles: [{ role: 'GURU', jenjang: 'SMKTR' }] });
    const siswa = token({ roles: [{ role: 'SISWA', jenjang: 'SMKTR' }] });
    const ortu = token({ roles: [{ role: 'ORANG_TUA', jenjang: 'SMKTR' }] });
    await request(server()).get('/api/v1/dashboard/siswa').set({ Authorization: `Bearer ${guru}`, 'X-Jenjang': 'SMKTR' }).expect(403);
    await request(server()).get('/api/v1/dashboard/siswa').set({ Authorization: `Bearer ${siswa}`, 'X-Jenjang': 'SMKTR' }).expect(200);
    await request(server()).get('/api/v1/dashboard/siswa?id_siswa=bukan-uuid').set({ Authorization: `Bearer ${ortu}`, 'X-Jenjang': 'SMKTR' }).expect(400);
  });

  it('GET /dashboard mengizinkan GURU & SISWA dan menolak KASIR 403', async () => {
    const kasir = token({ roles: [{ role: 'KASIR', jenjang: 'SMKTR' }] });
    const guru = token({ roles: [{ role: 'GURU', jenjang: 'SMKTR' }] });
    const siswa = token({ roles: [{ role: 'SISWA', jenjang: 'SMKTR' }] });
    await request(server()).get('/api/v1/dashboard').set({ Authorization: `Bearer ${kasir}`, 'X-Jenjang': 'SMKTR' }).expect(403);
    await request(server()).get('/api/v1/dashboard').set({ Authorization: `Bearer ${guru}`, 'X-Jenjang': 'SMKTR' }).expect(200);
    await request(server()).get('/api/v1/dashboard').set({ Authorization: `Bearer ${siswa}`, 'X-Jenjang': 'SMKTR' }).expect(200);
  });
});
