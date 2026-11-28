import { BadRequestException, type INestApplication, StreamableFile, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { paged } from '../src/common/api-result';
import { ArsipService } from '../src/modules/arsip/arsip.service';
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

describe('/arsip: gerbang akses (tanpa database)', () => {
  let app: INestApplication;
  const tu = token({ roles: [{ role: 'STAF_TU', jenjang: 'SD' }] });
  const ks = token({ roles: [{ role: 'KEPALA_SEKOLAH', jenjang: 'SD' }] });
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SD' }] });
  const kirim = (metode: 'get' | 'post' | 'patch' | 'delete', url: string, t?: string, jenjang: string | null = 'SD') => {
    let r = request(app.getHttpServer())[metode](`/api/v1/arsip${url}`);
    if (t) r = r.set('Authorization', `Bearer ${t}`);
    if (jenjang) r = r.set('X-Jenjang', jenjang);
    return r;
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
    // Hanya `list` dan `bukaBerkas` yang diganti stub supaya uji gerbang tidak menyentuh database/R2; metode lain tetap kode asli.
    const svc = app.get(ArsipService) as unknown as { list: unknown; bukaBerkas: unknown };
    svc.list = async () => paged([], 1, 20, 0);
    svc.bukaBerkas = async (_id: string, unduh = false) =>
      new StreamableFile(Buffer.from('%PDF'), { type: 'application/pdf', disposition: `${unduh ? 'attachment' : 'inline'}; filename="sk.pdf"`, length: 4 });
  });
  afterAll(async () => app.close());

  const semua = [['get', ''], ['get', `/${ID}`], ['get', `/${ID}/berkas`], ['post', ''], ['patch', `/${ID}`], ['delete', `/${ID}`]] as const;

  it.each(semua)('%s %s tanpa token: 401 envelope', async (metode, url) => {
    const res = await kirim(metode, url, undefined).expect(401);
    expect(res.body).toMatchObject({ success: false, data: null });
  });

  it.each(semua)('%s %s tanpa X-Jenjang: 403', async (metode, url) => {
    const res = await kirim(metode, url, tu, null).expect(403);
    expect(res.body.message).toBe('Header X-Jenjang wajib dikirim');
  });

  it.each(semua)('%s %s jenjang yang bukan hak user: 403', async (metode, url) => {
    const res = await kirim(metode, url, tu, 'SMKTR').expect(403);
    expect(res.body.message).toBe('Anda tidak memiliki akses ke jenjang ini');
  });

  it.each(semua)('%s %s role GURU: 403', async (metode, url) => {
    await kirim(metode, url, guru).expect(403);
  });

  it('kepala sekolah hanya membaca: GET daftar & berkas lolos gerbang, POST, PATCH, DELETE 403', async () => {
    const lolos = await kirim('get', '', ks).expect(200);
    expect(lolos.body).toMatchObject({ success: true, data: [], meta: { total: 0 } });
    const berkas = await kirim('get', `/${ID}/berkas`, ks).expect(200);
    expect(berkas.headers['content-type']).toContain('application/pdf');
    expect(berkas.headers['content-disposition']).toContain('inline');
    const unduh = await kirim('get', `/${ID}/berkas?unduh=true`, ks).expect(200);
    expect(unduh.headers['content-disposition']).toContain('attachment');
    await kirim('post', '', ks).expect(403);
    await kirim('patch', `/${ID}`, ks).send({ judul: 'x' }).expect(403);
    await kirim('delete', `/${ID}`, ks).expect(403);
  });

  it('id bukan UUID: 400; PATCH dengan judul null atau field asing: 400 envelope per field', async () => {
    await kirim('get', '/bukan-uuid', tu).expect(400);
    await kirim('get', '/bukan-uuid/berkas', tu).expect(400);
    await kirim('delete', '/bukan-uuid', tu).expect(400);
    const res = await kirim('patch', `/${ID}`, tu).send({ judul: null, id_storage_object: ID, tahun: '26' }).expect(400);
    expect(res.body).toMatchObject({ success: false, message: 'Validasi gagal', data: null });
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['judul', 'id_storage_object', 'tahun']));
  });

  it('GET dengan query tidak valid: 400', async () => {
    await kirim('get', '?limit=101', tu).expect(400);
    await kirim('get', '?tahun=abcd', tu).expect(400);
    await kirim('get', '?sort_by=deleted_at', tu).expect(400);
    await kirim('get', '?sort_order=acak', tu).expect(400);
    await kirim('get', `/${ID}/berkas?unduh=abc`, tu).expect(400);
  });

  it('POST bukan multipart (JSON): ditolak, tidak membuat arsip', async () => {
    const res = await kirim('post', '', tu).send({ judul: 'x', kategori: 'SK' });
    // Tanpa R2 terkonfigurasi: 503; dengan R2: 415. Keduanya menolak badan JSON.
    expect([415, 503]).toContain(res.status);
    expect(res.body.success).toBe(false);
  });
});
