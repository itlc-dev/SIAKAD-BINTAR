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
const ID = '11111111-1111-4111-8111-111111111111';

describe('modul siswa: gerbang akses (tanpa database)', () => {
  let app: INestApplication;
  const aj = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] });
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SD' }] });
  const sis = token({ roles: [{ role: 'SISWA', jenjang: 'SD' }] });
  const kasir = token({ roles: [{ role: 'KASIR', jenjang: 'SD' }] });
  const auth = (t: string) => ({ Authorization: `Bearer ${t}`, 'X-Jenjang': 'SD' });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  it.each(['/siswa', '/siswa/me', '/orang-tua', `/siswa/${ID}`])('%s tanpa token: 401', async (url) => {
    await request(app.getHttpServer()).get(`/api/v1${url}`).set('X-Jenjang', 'SD').expect(401);
  });

  it('tanpa X-Jenjang: 403', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/siswa').set('Authorization', `Bearer ${aj}`).expect(403);
    expect(res.body.message).toBe('Header X-Jenjang wajib dikirim');
  });

  it('KASIR tidak boleh membaca siswa; SISWA tidak boleh daftar siswa tetapi boleh /siswa/me (lolos gerbang)', async () => {
    await request(app.getHttpServer()).get('/api/v1/siswa').set(auth(kasir)).expect(403);
    await request(app.getHttpServer()).get('/api/v1/siswa').set(auth(sis)).expect(403);
    await request(app.getHttpServer()).get('/api/v1/siswa/me').set(auth(kasir)).expect(403);
  });

  it('GURU boleh GET tetapi tidak POST, PATCH, DELETE, dan PUT orang tua', async () => {
    const h = auth(guru);
    await request(app.getHttpServer()).post('/api/v1/siswa').set(h).send({}).expect(403);
    await request(app.getHttpServer()).patch(`/api/v1/siswa/${ID}`).set(h).send({}).expect(403);
    await request(app.getHttpServer()).delete(`/api/v1/siswa/${ID}`).set(h).expect(403);
    await request(app.getHttpServer()).put(`/api/v1/siswa/${ID}/orang-tua`).set(h).send({ orang_tua: [] }).expect(403);
    await request(app.getHttpServer()).get('/api/v1/orang-tua').set(h).expect(403);
  });

  it('jenjang yang bukan hak admin: 403', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/siswa').set({ Authorization: `Bearer ${aj}`, 'X-Jenjang': 'SMKTR' }).expect(403);
    expect(res.body.message).toBe('Anda tidak memiliki akses ke jenjang ini');
  });

  it('POST /siswa tidak valid: 400 dengan errors per field, tanpa menyentuh database', async () => {
    const res = await request(app.getHttpServer()).post('/api/v1/siswa').set(auth(aj))
      .send({ nisn: '123', nis: '', nama_lengkap: 'A', tanggal_lahir: '16-09-2013', jenis_kelamin: 'X', atribut_spesifik: [1], status_siswa: 'LULUS' }).expect(400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['nisn', 'nis', 'tanggal_lahir', 'jenis_kelamin', 'atribut_spesifik', 'status_siswa']));
  });

  it('PATCH tidak boleh mengubah nisn atau status_siswa (field asing 400)', async () => {
    const res = await request(app.getHttpServer()).patch(`/api/v1/siswa/${ID}`).set(auth(aj)).send({ nisn: '0012345678', status_siswa: 'LULUS' }).expect(400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['nisn', 'status_siswa']));
  });

  it('PATCH /siswa/:id/status & DELETE /siswa/:id: GURU 403; status tidak valid atau hapus tanpa konfirmasi ditolak 400', async () => {
    await request(app.getHttpServer()).patch(`/api/v1/siswa/${ID}/status`).set(auth(guru)).send({ status_siswa: 'PINDAH' }).expect(403);
    const badStatus = await request(app.getHttpServer()).patch(`/api/v1/siswa/${ID}/status`).set(auth(aj)).send({ status_siswa: 'ALUMNI' }).expect(400);
    expect(badStatus.body.errors.map((e: { field: string }) => e.field)).toContain('status_siswa');
    const badHapus = await request(app.getHttpServer()).delete(`/api/v1/siswa/${ID}`).set(auth(aj)).send({}).expect(400);
    expect(badHapus.body.errors.map((e: { field: string }) => e.field)).toContain('konfirmasi');
  });

  it('PATCH /orang-tua/:id (USL-025): GURU 403; nik, id_user, dan hubungan asing ditolak 400; id bukan UUID 400', async () => {
    await request(app.getHttpServer()).patch(`/api/v1/orang-tua/${ID}`).set(auth(guru)).send({ nama_lengkap: 'X' }).expect(403);
    const res = await request(app.getHttpServer()).patch(`/api/v1/orang-tua/${ID}`).set(auth(aj))
      .send({ nik: '1271010101010001', id_user: ID, hubungan: 'PAMAN' }).expect(400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['nik', 'id_user', 'hubungan']));
    await request(app.getHttpServer()).patch('/api/v1/orang-tua/bukan-uuid').set(auth(aj)).send({ nama_lengkap: 'X' }).expect(400);
  });

  it('tidak ada DELETE /orang-tua/:id (USL-025): 404', async () => {
    await request(app.getHttpServer()).delete(`/api/v1/orang-tua/${ID}`).set(auth(aj)).expect(404);
  });

  it('id bukan UUID 400; PUT orang tua dengan badan salah 400', async () => {
    await request(app.getHttpServer()).get('/api/v1/siswa/bukan-uuid').set(auth(aj)).expect(400);
    await request(app.getHttpServer()).put(`/api/v1/siswa/${ID}/orang-tua`).set(auth(aj)).send({ orang_tua: [{ id_orang_tua: 'x', hubungan: 'PAMAN' }] }).expect(400);
  });

  it('PUT/GET /orang-tua/:id/nik (F3-10): wajib login & ADMIN_JENJANG/STAF_TU; validasi UUID & 16 digit NIK', async () => {
    const stafTu = token({ roles: [{ role: 'STAF_TU', jenjang: 'SD' }] });
    await request(app.getHttpServer()).put(`/api/v1/orang-tua/${ID}/nik`).set('X-Jenjang', 'SD').send({ nik: '1271010101010001' }).expect(401);
    await request(app.getHttpServer()).get(`/api/v1/orang-tua/${ID}/nik`).set('X-Jenjang', 'SD').expect(401);

    for (const tk of [guru, sis, kasir]) {
      await request(app.getHttpServer()).put(`/api/v1/orang-tua/${ID}/nik`).set(auth(tk)).send({ nik: '1271010101010001' }).expect(403);
      await request(app.getHttpServer()).get(`/api/v1/orang-tua/${ID}/nik`).set(auth(tk)).expect(403);
    }

    await request(app.getHttpServer()).put('/api/v1/orang-tua/bukan-uuid/nik').set(auth(aj)).send({ nik: '1271010101010001' }).expect(400);
    await request(app.getHttpServer()).get('/api/v1/orang-tua/bukan-uuid/nik').set(auth(aj)).expect(400);

    for (const tk of [aj, stafTu]) {
      const pendek = await request(app.getHttpServer()).put(`/api/v1/orang-tua/${ID}/nik`).set(auth(tk)).send({ nik: '12345' }).expect(400);
      expect(pendek.body.errors.map((e: { field: string }) => e.field)).toContain('nik');
      const huruf = await request(app.getHttpServer()).put(`/api/v1/orang-tua/${ID}/nik`).set(auth(tk)).send({ nik: '127101010101000A' }).expect(400);
      expect(huruf.body.errors.map((e: { field: string }) => e.field)).toContain('nik');
      await request(app.getHttpServer()).put(`/api/v1/orang-tua/${ID}/nik`).set(auth(tk)).send({ nik: '1271010101010001', ekstra: true }).expect(400);
    }
  });
});
