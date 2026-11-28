import { BadRequestException, type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ok, paged } from '../src/common/api-result';
import { TokenService } from '../src/modules/auth/token.service';
import { KalenderService } from '../src/modules/kalender/kalender.service';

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
const ID = '11111111-1111-4111-8111-111111111111';

describe('Kalender Akademik /kalender (F3-12, tanpa database)', () => {
  let app: INestApplication;
  const server = () => app.getHttpServer();

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(KalenderService)
      .useValue({
        list: async () => paged([], 1, 50, 0),
        detail: async () => ok({ id: ID }),
        buat: async () => ok({ id: ID }),
        ubah: async () => ok({ id: ID }),
        hapus: async () => ok({ id: ID }),
      })
      .compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  it('tanpa token 401; semua user login (GURU, SISWA, SUPER_ADMIN) boleh GET /kalender tanpa X-Jenjang', async () => {
    await request(server()).get('/api/v1/kalender').expect(401);
    const guru = token({ roles: [{ role: 'GURU', jenjang: 'SD' }] });
    const siswa = token({ roles: [{ role: 'SISWA', jenjang: 'SD' }] });
    const sa = token({ roles: [{ role: 'SUPER_ADMIN', jenjang: null }] });
    await request(server()).get('/api/v1/kalender').set('Authorization', `Bearer ${guru}`).expect(200);
    await request(server()).get('/api/v1/kalender').set('Authorization', `Bearer ${siswa}`).expect(200);
    await request(server()).get('/api/v1/kalender').set('Authorization', `Bearer ${sa}`).expect(200);
  });

  it.each(['GURU', 'WALI_KELAS', 'SISWA', 'STAF_TU', 'KASIR', 'BENDAHARA'] as const)(
    'role %s ditolak 403 saat POST/PATCH/DELETE /kalender',
    async (role) => {
      const t = token({ roles: [{ role, jenjang: 'SD' }] });
      const h = { Authorization: `Bearer ${t}`, 'X-Jenjang': 'SD' };
      await request(server()).post('/api/v1/kalender').set(h).send({ judul: 'X', tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-02' }).expect(403);
      await request(server()).patch(`/api/v1/kalender/${ID}`).set(h).send({ judul: 'Y' }).expect(403);
      await request(server()).delete(`/api/v1/kalender/${ID}`).set(h).expect(403);
    },
  );

  it('SUPER_ADMIN tanpa X-Jenjang dan ADMIN_JENJANG / WAKIL_KEPALA_SEKOLAH dengan X-Jenjang lolos ke service', async () => {
    const sa = token({ roles: [{ role: 'SUPER_ADMIN', jenjang: null }] });
    const aj = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] });
    const wk = token({ roles: [{ role: 'WAKIL_KEPALA_SEKOLAH', jenjang: 'SD' }] });
    await request(server())
      .post('/api/v1/kalender')
      .set('Authorization', `Bearer ${sa}`)
      .send({ judul: 'Libur Yayasan', jenis: 'LIBUR', tgl_mulai: '2026-12-20', tgl_selesai: '2026-12-31' })
      .expect(201);
    await request(server())
      .post('/api/v1/kalender')
      .set({ Authorization: `Bearer ${aj}`, 'X-Jenjang': 'SD' })
      .send({ judul: 'PAS SD', jenis: 'UJIAN', tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-07', kode_jenjang: 'SD' })
      .expect(201);
    await request(server())
      .patch(`/api/v1/kalender/${ID}`)
      .set({ Authorization: `Bearer ${wk}`, 'X-Jenjang': 'SD' })
      .send({ judul: 'PAS SD Revisi' })
      .expect(200);
  });

  it('DTO menolak jenis/bulan/tanggal/field asing dengan 400', async () => {
    const sa = token({ roles: [{ role: 'SUPER_ADMIN', jenjang: null }] });
    await request(server()).get('/api/v1/kalender?bulan=2026-13').set('Authorization', `Bearer ${sa}`).expect(400);
    await request(server())
      .post('/api/v1/kalender')
      .set('Authorization', `Bearer ${sa}`)
      .send({ judul: '', jenis: 'INVALID', tgl_mulai: '01-12-2026', tgl_selesai: '2026-12-02', ekstra: 1 })
      .expect(400);
    await request(server()).get('/api/v1/kalender/bukan-uuid').set('Authorization', `Bearer ${sa}`).expect(400);
  });
});
