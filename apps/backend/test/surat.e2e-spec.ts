import {
  BadRequestException,
  type INestApplication,
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
  StreamableFile,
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
import { SuratController } from '../src/modules/surat/surat.controller';
import { SuratService } from '../src/modules/surat/surat.service';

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

const stubSuratService = {
  daftarTemplate: async () => paged([], 1, 20, 0),
  detailTemplate: async () => ok({ id: ID }),
  buatTemplate: async () => ok({ id: ID }, 'Template surat dibuat'),
  ubahTemplate: async () => ok({ id: ID }, 'Template surat diperbarui'),
  daftar: async () => paged([], 1, 20, 0),
  saya: async () => paged([], 1, 20, 0),
  detail: async () => ok({ id: ID }),
  buat: async () => ok({ id: ID }, 'Draf surat dibuat'),
  ubah: async () => ok({ id: ID }, 'Draf surat diperbarui'),
  ajukan: async () => ok({ id: ID }, 'Surat diajukan'),
  tandaTangani: async () => ok({ id: ID }, 'Surat ditandatangani'),
  bukaPdf: async () =>
    new StreamableFile(Buffer.from('%PDF-1.4'), { type: 'application/pdf', disposition: 'inline; filename="surat.pdf"', length: 8 }),
};

/**
 * Modul uji ringan (tanpa memuat seluruh 24 modul & PrismaClient agar worker Jest ESM tidak menabrak batas heap V8 di CI),
 * sambil tetap memasang rantai guard/middleware/filter/interceptor global identik dengan AppModule.
 * Registrasi penuh di AppModule & Swagger tetap diverifikasi oleh `test/swagger.e2e-spec.ts` dan `test/auth.e2e-spec.ts`.
 */
@Module({
  controllers: [SuratController],
  providers: [
    TokenService,
    { provide: SuratService, useValue: stubSuratService },
    { provide: APP_GUARD, useClass: FiturDikunciGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: JenjangScopeGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
class SuratE2eAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(JenjangMiddleware).forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}

describe('/surat: gerbang akses & routing (tanpa database)', () => {
  let app: INestApplication;
  const aj = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SMP' }] });
  const tu = token({ roles: [{ role: 'STAF_TU', jenjang: 'SMP' }] });
  const ks = token({ roles: [{ role: 'KEPALA_SEKOLAH', jenjang: 'SMP' }] });
  const siswa = token({ roles: [{ role: 'SISWA', jenjang: 'SMP' }] });
  const ortu = token({ roles: [{ role: 'ORANG_TUA', jenjang: 'SMP' }] });
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SMP' }] });

  const kirim = (metode: 'get' | 'post' | 'patch', url: string, t?: string, jenjang: string | null = 'SMP') => {
    let r = request(app.getHttpServer())[metode](`/api/v1/surat${url}`);
    if (t) r = r.set('Authorization', `Bearer ${t}`);
    if (jenjang) r = r.set('X-Jenjang', jenjang);
    return r;
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [SuratE2eAppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  const semua = [
    ['get', '/template'],
    ['get', `/template/${ID}`],
    ['post', '/template'],
    ['patch', `/template/${ID}`],
    ['get', '/saya'],
    ['get', ''],
    ['get', `/${ID}`],
    ['get', `/${ID}/pdf`],
    ['post', ''],
    ['patch', `/${ID}`],
    ['post', `/${ID}/ajukan`],
    ['post', `/${ID}/tanda-tangan`],
  ] as const;

  it.each(semua)('%s %s tanpa token: 401 envelope', async (metode, url) => {
    const res = await kirim(metode, url, undefined).expect(401);
    expect(res.body).toMatchObject({ success: false, data: null });
  });

  it.each(semua)('%s %s tanpa X-Jenjang: 403', async (metode, url) => {
    const res = await kirim(metode, url, aj, null).expect(403);
    expect(res.body.message).toBe('Header X-Jenjang wajib dikirim');
  });

  it('template surat: hanya ADMIN_JENJANG boleh POST/PATCH; STAF_TU & KEPALA_SEKOLAH boleh GET', async () => {
    await kirim('get', '/template', aj).expect(200);
    await kirim('get', '/template', tu).expect(200);
    await kirim('get', `/template/${ID}`, ks).expect(200);

    const payload = {
      kode_template: 'SK_UJI',
      nama_template: 'Surat Uji',
      jenis_surat: 'KETERANGAN_AKTIF',
      template_html: '<p>Isi surat uji untuk {{nama_siswa}}</p>',
    };
    await kirim('post', '/template', aj).send(payload).expect(201);
    await kirim('patch', `/template/${ID}`, aj).send({ is_active: false }).expect(200);

    await kirim('post', '/template', tu).send(payload).expect(403);
    await kirim('patch', `/template/${ID}`, tu).send({ is_active: false }).expect(403);
    await kirim('post', '/template', ks).send(payload).expect(403);
  });

  it('manajemen surat: AJ & TU boleh buat/ubah/ajukan tapi TIDAK boleh tanda-tangan; KS hanya baca & tanda-tangan', async () => {
    await kirim('post', '', tu).send({ id_template: ID, id_siswa: ID }).expect(201);
    await kirim('patch', `/${ID}`, tu).send({ data_isian: { keperluan: 'Beasiswa' } }).expect(200);
    await kirim('post', `/${ID}/ajukan`, tu).expect(200);
    await kirim('post', `/${ID}/tanda-tangan`, tu).expect(403);
    await kirim('post', `/${ID}/tanda-tangan`, aj).expect(403);

    await kirim('get', '', ks).expect(200);
    await kirim('post', `/${ID}/tanda-tangan`, ks).expect(200);
    await kirim('post', '', ks).send({ id_template: ID }).expect(403);
    await kirim('patch', `/${ID}`, ks).send({ data_isian: {} }).expect(403);
    await kirim('post', `/${ID}/ajukan`, ks).expect(403);
  });

  it('SISWA & ORANG_TUA hanya boleh GET /saya, GET /:id, dan GET /:id/pdf; GURU biasa ditolak semua', async () => {
    await kirim('get', '/saya', siswa).expect(200);
    await kirim('get', '/saya', ortu).expect(200);
    await kirim('get', `/${ID}`, siswa).expect(200);
    const pdf = await kirim('get', `/${ID}/pdf`, siswa).expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');

    await kirim('get', '', siswa).expect(403);
    await kirim('get', '/template', siswa).expect(403);
    await kirim('post', '', siswa).send({ id_template: ID }).expect(403);
    await kirim('get', '/saya', guru).expect(403);
    await kirim('get', '', guru).expect(403);
  });

  it('validasi DTO & UUID menolak input tidak valid dengan 400', async () => {
    await kirim('get', '/bukan-uuid', aj).expect(400);
    await kirim('get', '/template/bukan-uuid', aj).expect(400);
    await kirim('get', '?status=SEMBARANG', aj).expect(400);
    await kirim('post', '/template', aj)
      .send({ kode_template: 'a b', nama_template: 'x', jenis_surat: 'SALAH', template_html: 'pendek' })
      .expect(400);
    await kirim('post', '', tu).send({ id_template: 'bukan-uuid', status_surat: 'DITANDATANGANI' }).expect(400);
  });
});
