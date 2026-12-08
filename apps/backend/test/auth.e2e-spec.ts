import { BadRequestException, type INestApplication, ValidationPipe } from '@nestjs/common';
import { ModulesContainer, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AUTHENTICATED, IS_PUBLIC, ROLES } from '../src/common/guards/access';
import { TokenService } from '../src/modules/auth/token.service';

// F2-10: E2E Auth + guard tanpa database. ID kasus merujuk docs/06_qa/KASUS_UJI_AUTH.md.
// Hanya kasus yang ditolak SEBELUM menyentuh database yang diuji di sini; kasus yang butuh database
// (login benar, refresh berputar, dst.) dijalankan docs/06_qa/g1-cek-auth.mjs terhadap API hidup.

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
const rahasiaAccess = () => process.env.JWT_ACCESS_SECRET as string;
const BASE = { jenjang: ['SD'], roles: [{ role: 'GURU', jenjang: 'SD' }] };

describe('Auth + guard: gerbang akses (tanpa database)', () => {
  let app: INestApplication;
  const server = () => app.getHttpServer();
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SD' }] });
  const adminSd = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] });
  const yayasan = token({ jenjang: [], roles: [{ role: 'YAYASAN', jenjang: null }] });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  describe('Token akses (TOK-03 sampai TOK-06)', () => {
    it('TOK-03: tanpa Authorization = 401 dengan envelope galat', async () => {
      const res = await request(server()).get('/api/v1/users').expect(401);
      expect(res.body).toMatchObject({ success: false, message: 'Token tidak ada', data: null });
    });

    it('TOK-04: skema selain Bearer dan token sampah = 401', async () => {
      await request(server()).get('/api/v1/users').set('Authorization', 'Basic abc').expect(401);
      await request(server()).get('/api/v1/users').set('Authorization', 'Bearer abc').expect(401);
      await request(server()).get('/api/v1/users').set('Authorization', 'Bearer ').expect(401);
    });

    it('TOK-05: access token kedaluwarsa = 401', async () => {
      const lama = jwt.sign(BASE, rahasiaAccess(), { algorithm: 'HS256', subject: 'u-1', expiresIn: -60 });
      await request(server()).get('/api/v1/users').set('Authorization', `Bearer ${lama}`).expect(401);
    });

    it('TOK-06: ditandatangani rahasia lain = 401', async () => {
      const palsu = jwt.sign(BASE, 'rahasia-lain-rahasia-lain-rahasia-lain-0123', { algorithm: 'HS256', subject: 'u-1' });
      await request(server()).get('/api/v1/users').set('Authorization', `Bearer ${palsu}`).expect(401);
    });

    it('TOK-06: token alg=none = 401', async () => {
      const tanpaTtd = jwt.sign(BASE, '', { algorithm: 'none', subject: 'u-1' });
      await request(server()).get('/api/v1/users').set('Authorization', `Bearer ${tanpaTtd}`).expect(401);
    });

    it('TOK-04: payload tanpa roles = 401', async () => {
      const tanpaRole = jwt.sign({ jenjang: ['SD'] }, rahasiaAccess(), { algorithm: 'HS256', subject: 'u-1', expiresIn: 60 });
      await request(server()).get('/api/v1/users').set('Authorization', `Bearer ${tanpaRole}`).expect(401);
    });

    it('route @Authenticated() (/auth/me, /auth/logout) tetap menolak tanpa token', async () => {
      await request(server()).get('/api/v1/auth/me').expect(401);
      await request(server()).post('/api/v1/auth/logout').send({ refresh_token: 'x' }).expect(401);
    });
  });

  describe('Route publik (AUTH-01, SES-01)', () => {
    it('POST /auth/login publik: tanpa token tidak 401, badan kosong = 400 per field', async () => {
      const res = await request(server()).post('/api/v1/auth/login').send({}).expect(400);
      expect(res.body.message).toBe('Validasi gagal');
      expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['username', 'password']));
    });

    it('POST /auth/login menolak field asing (forbidNonWhitelisted)', async () => {
      await request(server()).post('/api/v1/auth/login').send({ username: 'a', password: 'b', admin: true }).expect(400);
    });

    it('POST /auth/refresh publik: tanpa refresh_token (body maupun cookie) = 400', async () => {
      const res = await request(server()).post('/api/v1/auth/refresh').send({}).expect(400);
      expect(res.body.errors.map((e: { field: string }) => e.field)).toContain('refresh_token');
    });

    it('POST /auth/refresh dengan cookie SSO dari Origin tidak dikenal ditolak 403 (CSRF)', async () => {
      const asal = process.env.CORS_ORIGINS;
      process.env.CORS_ORIGINS = 'https://sso.ypbinatarunajaya.sch.id,https://siakad.ypbinatarunajaya.sch.id,https://sma.ypbinatarunajaya.sch.id';
      try {
        await request(server())
          .post('/api/v1/auth/refresh')
          .set('Cookie', `siakad_rt=${'a'.repeat(40)}`)
          .set('Origin', 'https://situs-asing.example')
          .send({})
          .expect(403);
      } finally {
        if (asal === undefined) delete process.env.CORS_ORIGINS;
        else process.env.CORS_ORIGINS = asal;
      }
    });
  });

  describe('Guard role (GRD-01, GRD-08)', () => {
    it('GRD-01: GURU ditolak 403 di GET /users', async () => {
      const res = await request(server()).get('/api/v1/users').set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD').expect(403);
      expect(res.body).toMatchObject({ success: false, message: 'Role Anda tidak diizinkan' });
    });

    it.each(['SISWA', 'ORANG_TUA', 'KASIR', 'STAF_TU', 'KEPALA_SEKOLAH'] as const)('GRD-01: %s ditolak 403 di POST /users', async (role) => {
      const t = token({ roles: [{ role, jenjang: 'SD' }] });
      await request(server()).post('/api/v1/users').set('Authorization', `Bearer ${t}`).set('X-Jenjang', 'SD').send({}).expect(403);
    });

    it('GRD-08: GURU, YAYASAN, dan ADMIN_JENJANG lintas jenjang ditolak 403 di PUT /users/:id/roles; ADMIN_JENJANG di jenjangnya lolos guard', async () => {
      const idUji = '7f0b8f64-5f0e-4f6a-9b0e-3b8a7a3d2c11';
      await request(server()).put(`/api/v1/users/${idUji}/roles`)
        .set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD').send({ roles: [] }).expect(403);
      await request(server()).put(`/api/v1/users/${idUji}/roles`)
        .set('Authorization', `Bearer ${yayasan}`).send({ roles: [] }).expect(403);
      await request(server()).put(`/api/v1/users/${idUji}/roles`)
        .set('Authorization', `Bearer ${adminSd}`).set('X-Jenjang', 'SMP').send({ roles: [] }).expect(403);
      // ADMIN_JENJANG dengan X-Jenjang miliknya lolos RolesGuard dan mencapai ValidationPipe (400 bila body tak sah)
      await request(server()).put(`/api/v1/users/${idUji}/roles`)
        .set('Authorization', `Bearer ${adminSd}`).set('X-Jenjang', 'SD').send({ roles: 'bukan-array' }).expect(400);
    });

    it('YAYASAN ditolak 403 pada manajemen user, bulk-generate, dan route unit jenjang', async () => {
      await request(server()).get('/api/v1/users').set('Authorization', `Bearer ${yayasan}`).expect(403);
      await request(server()).post('/api/v1/users').set('Authorization', `Bearer ${yayasan}`).send({}).expect(403);
      await request(server()).post('/api/v1/users/bulk-generate').set('Authorization', `Bearer ${yayasan}`).send({}).expect(403);
      await request(server()).get('/api/v1/siswa').set('Authorization', `Bearer ${yayasan}`).set('X-Jenjang', 'SD').expect(403);
    });

    it('role berjenjang tidak berlaku di jenjang lain: ADMIN_JENJANG SD dengan X-Jenjang SMP = 403', async () => {
      await request(server()).get('/api/v1/users').set('Authorization', `Bearer ${adminSd}`).set('X-Jenjang', 'SMP').expect(403);
    });
  });

  describe('Guard jenjang dan X-Jenjang (JEN-01 sampai JEN-05)', () => {
    it('JEN-01: X-Jenjang tidak valid = 400', async () => {
      const res = await request(server()).get('/api/v1/users').set('Authorization', `Bearer ${adminSd}`).set('X-Jenjang', 'XX').expect(400);
      expect(res.body.message).toBe('Header X-Jenjang tidak valid');
    });

    it('JEN-01: X-Jenjang huruf kecil dianggap tidak valid', async () => {
      await request(server()).get('/api/v1/users').set('Authorization', `Bearer ${adminSd}`).set('X-Jenjang', 'sd').expect(400);
    });

    it('JEN-02: route jenjang tanpa X-Jenjang = 403', async () => {
      const res = await request(server()).get('/api/v1/siswa').set('Authorization', `Bearer ${adminSd}`).expect(403);
      expect(res.body.message).toBe('Header X-Jenjang wajib dikirim');
    });

    it('JEN-04: akses silang jenjang pada route jenjang = 403', async () => {
      const res = await request(server()).get('/api/v1/siswa').set('Authorization', `Bearer ${adminSd}`).set('X-Jenjang', 'SMP').expect(403);
      expect(res.body.message).toBe('Anda tidak memiliki akses ke jenjang ini');
    });

    it('JEN-06: header bukan bukti akses: user SD tidak bisa menyamar jadi SMK', async () => {
      await request(server()).get('/api/v1/siswa').set('Authorization', `Bearer ${adminSd}`).set('X-Jenjang', 'SMKTR').expect(403);
    });

    it('JEN-04: role global (jenjang null) tetap butuh akses jenjang pada claim token', async () => {
      const t = token({ jenjang: ['SD'], roles: [{ role: 'ADMIN_JENJANG', jenjang: null }] });
      await request(server()).get('/api/v1/siswa').set('Authorization', `Bearer ${t}`).set('X-Jenjang', 'SMP').expect(403);
    });
  });

  describe('Setiap route mendeklarasikan akses (GRD-10)', () => {
    it('tidak ada route tanpa @Roles(), @Public(), atau @Authenticated()', () => {
      const reflector = app.get(Reflector);
      const tanpaDeklarasi: string[] = [];
      let jumlahRoute = 0;
      for (const modul of app.get(ModulesContainer).values()) {
        for (const wrapper of modul.controllers.values()) {
          const kelas = wrapper.metatype as (new (...a: unknown[]) => object) | null;
          if (!kelas) continue;
          const proto = kelas.prototype as Record<string, unknown>;
          for (const nama of Object.getOwnPropertyNames(proto)) {
            const handler = proto[nama];
            if (nama === 'constructor' || typeof handler !== 'function') continue;
            if (!Reflect.hasMetadata('method', handler)) continue; // bukan route (METHOD_METADATA)
            jumlahRoute++;
            const target = [handler, kelas];
            const publik = reflector.getAllAndOverride<boolean>(IS_PUBLIC, target);
            const terautentikasi = reflector.getAllAndOverride<boolean>(AUTHENTICATED, target);
            const roles = reflector.getAllAndOverride<string[] | undefined>(ROLES, target);
            if (!publik && !terautentikasi && !roles?.length) tanpaDeklarasi.push(`${kelas.name}.${nama}`);
          }
        }
      }
      expect(jumlahRoute).toBeGreaterThan(50); // jaga agar tes ini tidak kosong secara diam-diam
      expect(tanpaDeklarasi).toEqual([]);
    });
  });
});
