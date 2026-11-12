import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TokenService } from '../src/modules/auth/token.service';

const token = (p: Partial<AccessTokenPayload>) =>
  new TokenService().signAccess({ sub: 'u-1', jenjang: ['SD'], roles: [], ...p }).token;

/** `GET /roles` dan `GET /unit-jenjang` (USL-025, BUG-006): route yayasan, hanya SUPER_ADMIN seperti `PUT /users/:id/roles`. */
describe('referensi role dan unit jenjang: gerbang akses (tanpa database)', () => {
  let app: INestApplication;
  const aj = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] });
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SD' }] });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });
  afterAll(async () => app.close());

  it.each(['/api/v1/roles', '/api/v1/unit-jenjang'])('%s tanpa token: 401', async (url) => {
    await request(app.getHttpServer()).get(url).expect(401);
  });

  it.each(['/api/v1/roles', '/api/v1/unit-jenjang'])('%s untuk ADMIN_JENJANG dan GURU: 403 (hanya SUPER_ADMIN)', async (url) => {
    await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${aj}`).expect(403);
    await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${guru}`).expect(403);
  });
});
