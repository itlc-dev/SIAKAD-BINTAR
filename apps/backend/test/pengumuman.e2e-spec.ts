import {
  BadRequestException,
  type INestApplication,
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
  ValidationPipe,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import request from 'supertest';
import { ok, paged, ResponseInterceptor } from '../src/common/api-result';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { JenjangScopeGuard, RolesGuard } from '../src/common/guards/access';
import { FiturDikunciGuard } from '../src/common/guards/fitur-dikunci.guard';
import { JenjangMiddleware } from '../src/common/middleware/jenjang.middleware';
import { JwtAuthGuard } from '../src/modules/auth/jwt-auth.guard';
import { TokenService } from '../src/modules/auth/token.service';
import { PengumumanController } from '../src/modules/pengumuman/pengumuman.controller';
import { PengumumanService } from '../src/modules/pengumuman/pengumuman.service';

const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: (errors) =>
    new BadRequestException(
      errors.map((e) => ({
        field: e.property,
        message: Object.values(e.constraints ?? {}).join(', ') || 'Tidak valid',
      })),
    ),
});

const token = (p: Partial<AccessTokenPayload>) =>
  new TokenService().signAccess({ sub: 'u-1', jenjang: ['SMP'], roles: [], ...p }).token;

const ID = '11111111-1111-4111-8111-111111111111';

const stubPengumumanService = {
  list: async () => paged([], 1, 20, 0),
  detail: async () => ok({ id: ID }),
  buat: async () => ok({ id: ID }, 'Pengumuman dibuat'),
  ubah: async () => ok({ id: ID }, 'Pengumuman diperbarui'),
  hapus: async () => ok({ id: ID }, 'Pengumuman dihapus'),
};

@Module({
  controllers: [PengumumanController],
  providers: [
    TokenService,
    { provide: PengumumanService, useValue: stubPengumumanService },
    { provide: APP_GUARD, useClass: FiturDikunciGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: JenjangScopeGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
class PengumumanE2eAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(JenjangMiddleware).forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}

describe('/pengumuman: gerbang akses [Y] & validasi (tanpa database)', () => {
  let app: INestApplication;
  const siswa = token({ roles: [{ role: 'SISWA', jenjang: 'SMP' }] });
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SMP' }] });
  const aj = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SMP' }] });
  const tu = token({ roles: [{ role: 'STAF_TU', jenjang: 'SMP' }] });
  const ks = token({ roles: [{ role: 'KEPALA_SEKOLAH', jenjang: 'SMP' }] });
  const sa = token({ jenjang: ['SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM'], roles: [{ role: 'SUPER_ADMIN', jenjang: null }] });

  const kirim = (metode: 'get' | 'post' | 'patch' | 'delete', url: string, t?: string, jenjang?: string) => {
    let r = request(app.getHttpServer())[metode](`/api/v1/pengumuman${url}`);
    if (t) r = r.set('Authorization', `Bearer ${t}`);
    if (jenjang) r = r.set('X-Jenjang', jenjang);
    return r;
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [PengumumanE2eAppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  it.each([['get', ''], ['get', `/${ID}`], ['post', ''], ['patch', `/${ID}`], ['delete', `/${ID}`]] as const)(
    '%s %s tanpa token: 401',
    async (metode, url) => {
      await kirim(metode, url).expect(401);
    },
  );

  it('route [Y] berjalan TANPA X-Jenjang: semua role login boleh GET; hanya pengelola boleh POST/PATCH/DELETE', async () => {
    await kirim('get', '', siswa).expect(200);
    await kirim('get', `/${ID}`, guru).expect(200);
    await kirim('get', '', sa).expect(200);

    const payload = { judul: 'Pengumuman Libur', isi: 'Isi pengumuman resmi sekolah.', kode_jenjang: 'SMP' };
    await kirim('post', '', siswa, 'SMP').send(payload).expect(403);
    await kirim('post', '', guru, 'SMP').send(payload).expect(403);
    await kirim('patch', `/${ID}`, guru, 'SMP').send({ disematkan: true }).expect(403);
    await kirim('delete', `/${ID}`, siswa, 'SMP').expect(403);

    await kirim('post', '', sa).send({ judul: 'Info Yayasan', isi: 'Pengumuman tingkat yayasan.' }).expect(201);
    await kirim('post', '', aj, 'SMP').send(payload).expect(201);
    await kirim('post', '', tu, 'SMP').send(payload).expect(201);
    await kirim('patch', `/${ID}`, ks, 'SMP').send({ disematkan: true }).expect(200);
    await kirim('delete', `/${ID}`, sa).expect(200);
  });

  it('validasi DTO & UUID menolak input tidak sah (400)', async () => {
    await kirim('get', '/bukan-uuid', siswa).expect(400);
    await kirim('get', '?kategori=SALAH', siswa).expect(400);
    await kirim('get', '?jenjang=PAUD', sa).expect(400);
    await kirim('post', '', aj, 'SMP').send({ judul: 'ab', isi: 'xyz', kategori: 'TIDAK_ADA', id_rombel: 'bukan-uuid' }).expect(400);
    await kirim('post', '', aj, 'SMP').send({ judul: 'Judul Sah', isi: 'Isi pengumuman cukup panjang', dibuat_oleh: ID }).expect(400);
  });
});
