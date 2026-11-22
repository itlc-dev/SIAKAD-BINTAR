import { BadRequestException, type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TokenService } from '../src/modules/auth/token.service';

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
