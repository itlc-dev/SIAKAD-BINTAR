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

describe('modul kelas: gerbang akses (tanpa database)', () => {
  let app: INestApplication;
  const aj = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] });
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SD' }] });
  const rute = ['/api/v1/tahun-ajaran', '/api/v1/semester', '/api/v1/kelas', '/api/v1/rombel'];

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  it.each(rute)('%s tanpa token: 401', async (url) => {
    await request(app.getHttpServer()).get(url).set('X-Jenjang', 'SD').expect(401);
  });

  it.each(rute)('%s tanpa X-Jenjang: 403', async (url) => {
    const res = await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${aj}`).expect(403);
    expect(res.body.message).toBe('Header X-Jenjang wajib dikirim');
  });

  it.each(['/api/v1/tahun-ajaran', '/api/v1/kelas'])('%s untuk GURU: 403 (hanya ADMIN_JENJANG)', async (url) => {
    await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD').expect(403);
  });

  // BUG-027 + UX-06: GET /semester adalah data referensi non-PII untuk pemilih semester staf, siswa, dan orang tua;
  // peran di luar daftar (mis. PUSTAKAWAN) tetap ditolak 403, dan menulis/aktivasi tetap hanya ADMIN_JENJANG.
  it('GET /semester untuk PUSTAKAWAN: 403; POST /semester & aktivasi TA/semester untuk GURU/SISWA: 403', async () => {
    const pustakawan = token({ roles: [{ role: 'PUSTAKAWAN', jenjang: 'SD' }] });
    const siswa = token({ roles: [{ role: 'SISWA', jenjang: 'SD' }] });
    const id = '3f2b8c1e-5d4a-4e7b-9c3d-2a1b0c9d8e7f';
    await request(app.getHttpServer()).get('/api/v1/semester').set('Authorization', `Bearer ${pustakawan}`).set('X-Jenjang', 'SD').expect(403);
    await request(app.getHttpServer()).post('/api/v1/semester').set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD')
      .send({}).expect(403);
    await request(app.getHttpServer()).patch(`/api/v1/tahun-ajaran/${id}/aktifkan`).set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD')
      .send({ kata_sandi: 'x', alasan: 'coba' }).expect(403);
    await request(app.getHttpServer()).patch(`/api/v1/semester/${id}/aktifkan`).set('Authorization', `Bearer ${siswa}`).set('X-Jenjang', 'SD')
      .send({ kata_sandi: 'x', alasan: 'coba' }).expect(403);
    await request(app.getHttpServer()).post(`/api/v1/tahun-ajaran/${id}/import`).set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD')
      .send({}).expect(403);
  });

  it('BUG-01 / FITUR-01: validasi DTO PATCH aktivasi TA/semester dan POST import TA (400 tanpa database)', async () => {
    const id = '3f2b8c1e-5d4a-4e7b-9c3d-2a1b0c9d8e7f';
    const badTa = await request(app.getHttpServer()).patch(`/api/v1/tahun-ajaran/${id}/aktifkan`)
      .set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD')
      .send({ id_semester: 'bukan-uuid' }).expect(400);
    expect(badTa.body.errors.map((e: { field: string }) => e.field)).toContain('id_semester');

    const badImp = await request(app.getHttpServer()).post(`/api/v1/tahun-ajaran/${id}/import`)
      .set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD')
      .send({ id_tahun_ajaran_asal: 'bukan-uuid', entitas: [] }).expect(400);
    expect(badImp.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['id_tahun_ajaran_asal', 'entitas']));
  });

  it('PUT /rombel/:id/siswa untuk GURU: 403', async () => {
    await request(app.getHttpServer()).put('/api/v1/rombel/11111111-1111-1111-1111-111111111111/siswa')
      .set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD').send({ siswa: [] }).expect(403);
  });

  it('GET /rombel/:id dan /rombel/:id/siswa (USL-025): KASIR 403 (STAF_TU diizinkan sejak BUG-077), id bukan UUID 400, status asing 400', async () => {
    const tu = token({ roles: [{ role: 'KASIR', jenjang: 'SD' }] });
    // UUID v4 yang sah: ParseUUIDPipe menolak 1111...-1111 (digit versi dan varian tidak sah).
    const id = '3f2b8c1e-5d4a-4e7b-9c3d-2a1b0c9d8e7f';
    for (const url of [`/api/v1/rombel/${id}`, `/api/v1/rombel/${id}/siswa`]) {
      await request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${tu}`).set('X-Jenjang', 'SD').expect(403);
      await request(app.getHttpServer()).get(url).set('X-Jenjang', 'SD').expect(401);
    }
    await request(app.getHttpServer()).get('/api/v1/rombel/bukan-uuid').set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD').expect(400);
    const res = await request(app.getHttpServer()).get(`/api/v1/rombel/${id}/siswa?status=NAIK`)
      .set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD').expect(400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(['status']);
  });

  it('jenjang yang bukan hak admin: 403', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/kelas').set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SMKTR').expect(403);
    expect(res.body.message).toBe('Anda tidak memiliki akses ke jenjang ini');
  });

  it('POST /kelas dengan badan tidak valid: 400 dengan errors per field, tanpa menyentuh database', async () => {
    const res = await request(app.getHttpServer()).post('/api/v1/kelas').set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD')
      .send({ nama_kelas: '', tingkat: '1', program_keahlian: 'x', kapasitas: 0 }).expect(400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['nama_kelas', 'program_keahlian', 'kapasitas']));
  });

  it('POST /semester dan PUT siswa: id bukan UUID dan format tanggal salah ditolak 400 (nama semester opsional)', async () => {
    const s = await request(app.getHttpServer()).post('/api/v1/semester').set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD')
      .send({ id_tahun_ajaran: 'x', semester_ke: 3, tgl_mulai: '13-07-2026', tgl_selesai: '2026-12-19' }).expect(400);
    const fields = s.body.errors.map((e: { field: string }) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['id_tahun_ajaran', 'semester_ke', 'tgl_mulai']));
    expect(fields).not.toContain('nama');
    await request(app.getHttpServer()).put('/api/v1/rombel/bukan-uuid/siswa').set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD').send({ siswa: [] }).expect(400);
  });

  it('K-14 / PRM-16: GET /semester/kesiapan-naik dan POST /semester/naik khusus ADMIN_JENJANG, validasi DTO 400', async () => {
    await request(app.getHttpServer()).get('/api/v1/semester/kesiapan-naik').set('X-Jenjang', 'SD').expect(401);
    await request(app.getHttpServer()).get('/api/v1/semester/kesiapan-naik').set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD').expect(403);
    await request(app.getHttpServer()).post('/api/v1/semester/naik').set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD')
      .send({ id_semester_tujuan: '3f2b8c1e-5d4a-4e7b-9c3d-2a1b0c9d8e7f', konfirmasi_nama: '2026/2027 · Semester Genap', kata_sandi: 'abc' }).expect(403);
    const bad = await request(app.getHttpServer()).post('/api/v1/semester/naik').set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD')
      .send({ id_semester_tujuan: 'x', konfirmasi_nama: '', kata_sandi: '' }).expect(400);
    expect(bad.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['id_semester_tujuan', 'konfirmasi_nama', 'kata_sandi']));
  });

  it('POST /tahun-ajaran menolak kode selain XXXX/XXXX berurutan (400)', async () => {
    const bad = await request(app.getHttpServer()).post('/api/v1/tahun-ajaran').set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD')
      .send({ kode: 'bebas', tgl_mulai: '2026-07-13', tgl_selesai: '2027-06-19' }).expect(400);
    expect(bad.body.errors.map((e: { field: string }) => e.field)).toContain('kode');
    const badSeq = await request(app.getHttpServer()).post('/api/v1/tahun-ajaran').set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD')
      .send({ kode: '2026/2028', tgl_mulai: '2026-07-13', tgl_selesai: '2027-06-19' }).expect(400);
    expect(badSeq.body.errors.map((e: { field: string }) => e.field)).toContain('kode');
  });

  it('ADM-11: /kelas/template hanya ADMIN_JENJANG dan validasi DTO 400', async () => {
    await request(app.getHttpServer()).get('/api/v1/kelas/template').set('X-Jenjang', 'SD').expect(401);
    await request(app.getHttpServer()).get('/api/v1/kelas/template').set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD').expect(403);
    const bad = await request(app.getHttpServer()).post('/api/v1/kelas/template').set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD')
      .send({ nama_template: '', urutan: -1 }).expect(400);
    expect(bad.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['nama_template', 'urutan']));
    await request(app.getHttpServer()).patch('/api/v1/kelas/template/bukan-uuid').set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD')
      .send({ nama_template: 'A' }).expect(400);
  });

  it('ADM-11: menulis template (POST, PATCH, DELETE) oleh GURU ditolak 403, tanpa token 401', async () => {
    const id = '3f2b8c1e-5d4a-4e7b-9c3d-2a1b0c9d8e7f';
    const g = (r: request.Test) => r.set('Authorization', `Bearer ${guru}`).set('X-Jenjang', 'SD');
    await g(request(app.getHttpServer()).post('/api/v1/kelas/template')).send({ nama_template: 'A' }).expect(403);
    await g(request(app.getHttpServer()).patch(`/api/v1/kelas/template/${id}`)).send({ nama_template: 'B' }).expect(403);
    await g(request(app.getHttpServer()).delete(`/api/v1/kelas/template/${id}`)).expect(403);
    await request(app.getHttpServer()).delete(`/api/v1/kelas/template/${id}`).set('X-Jenjang', 'SD').expect(401);
  });

  it('ADM-11: DELETE /kelas/template/:id dengan id bukan UUID = 400, PATCH dengan is_active bukan boolean = 400', async () => {
    await request(app.getHttpServer()).delete('/api/v1/kelas/template/bukan-uuid').set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD').expect(400);
    await request(app.getHttpServer()).patch('/api/v1/kelas/template/3f2b8c1e-5d4a-4e7b-9c3d-2a1b0c9d8e7f')
      .set('Authorization', `Bearer ${aj}`).set('X-Jenjang', 'SD').send({ is_active: 'ya' }).expect(400);
  });
});
