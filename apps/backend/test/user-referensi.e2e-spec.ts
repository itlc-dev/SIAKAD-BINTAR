import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TokenService } from '../src/modules/auth/token.service';

const token = (p: Partial<AccessTokenPayload>) =>
  new TokenService().signAccess({ sub: 'u-1', jenjang: ['SD'], roles: [], ...p }).token;

/** `GET /roles` dan `GET /unit-jenjang` (USL-025, BUG-006): hanya SUPER_ADMIN dan ADMIN_JENJANG (dengan X-Jenjang wewenangnya). */
describe('referensi role dan unit jenjang: gerbang akses (tanpa database)', () => {
  let app: INestApplication;
  const aj = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] });
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SD' }] });
  const yayasan = token({ jenjang: [], roles: [{ role: 'YAYASAN', jenjang: null }] });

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

  it.each(['/api/v1/roles', '/api/v1/unit-jenjang'])('%s menolak GURU, YAYASAN, dan ADMIN_JENJANG tanpa/salah X-Jenjang (403)', async (url) => {
    await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD').expect(403);
    await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${yayasan}`).expect(403);
    await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${aj}`).expect(403);
    await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SMP').expect(403);
  });
});
