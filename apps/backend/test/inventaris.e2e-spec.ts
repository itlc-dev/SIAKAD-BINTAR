import { BadRequestException, type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ok, paged } from '../src/common/api-result';
import { AsetService } from '../src/modules/inventaris/aset.service';
import { PemeliharaanService } from '../src/modules/inventaris/pemeliharaan.service';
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

describe('/inventaris/{kategori,aset}: gerbang akses (tanpa database)', () => {
  let app: INestApplication;
  const tu = token({ roles: [{ role: 'STAF_TU', jenjang: 'SD' }] });
  const ks = token({ roles: [{ role: 'KEPALA_SEKOLAH', jenjang: 'SD' }] });
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SD' }] });
  const kirim = (metode: 'get' | 'post' | 'patch' | 'delete', url: string, t?: string, jenjang: string | null = 'SD') => {
    let r = request(app.getHttpServer())[metode](`/api/v1/inventaris${url}`);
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
    // Hanya endpoint baca yang diganti stub supaya uji gerbang & buka-kunci N2 tidak menyentuh database; metode lain tetap kode asli.
    const asetSvc = app.get(AsetService) as unknown as { list: unknown; get: unknown };
    asetSvc.list = async () => paged([], 1, 20, 0);
    asetSvc.get = async (id: string) => ok({ id, kode_aset: 'LPT-001', nama_aset: 'Laptop' });
    (app.get(PemeliharaanService) as unknown as { list: unknown }).list = async () => paged([], 1, 20, 0);
  });
  afterAll(async () => app.close());

  const semua = [
    ['get', '/kategori'], ['post', '/kategori'], ['get', '/aset'], ['get', `/aset/${ID}`], ['post', '/aset'], ['patch', `/aset/${ID}`], ['delete', `/aset/${ID}`],
    ['get', `/aset/${ID}/pemeliharaan`], ['post', `/aset/${ID}/pemeliharaan`],
  ] as const;

  it.each(semua)('%s %s tanpa token: 401 envelope (tidak lagi terkunci 503)', async (metode, url) => {
    const res = await kirim(metode, url, undefined).expect(401);
    expect(res.body).toMatchObject({ success: false, data: null });
  });

  it.each(semua)('%s %s tanpa X-Jenjang: 403', async (metode, url) => {
    const res = await kirim(metode, url, tu, null).expect(403);
    expect(res.body.message).toBe('Header X-Jenjang wajib dikirim');
  });

  it.each(semua)('%s %s jenjang yang bukan hak user: 403 (X-Jenjang bukan bukti akses)', async (metode, url) => {
    const res = await kirim(metode, url, tu, 'SMKTR').expect(403);
    expect(res.body.message).toBe('Anda tidak memiliki akses ke jenjang ini');
  });

  it.each(semua)('%s %s role GURU: 403', async (metode, url) => {
    await kirim(metode, url, guru).expect(403);
  });

  it('N2 buka kunci: STAF_TU dapat membaca daftar aset, detail aset, dan riwayat pemeliharaan (200, bukan 503)', async () => {
    const daftar = await kirim('get', '/aset', tu).expect(200);
    expect(daftar.body).toMatchObject({ success: true, data: [], meta: { total: 0 } });
    const detail = await kirim('get', `/aset/${ID}`, tu).expect(200);
    expect(detail.body).toMatchObject({ success: true, data: { id: ID } });
    const riwayat = await kirim('get', `/aset/${ID}/pemeliharaan`, tu).expect(200);
    expect(riwayat.body).toMatchObject({ success: true, data: [], meta: { total: 0 } });
  });

  it('kepala sekolah hanya boleh membaca aset: GET daftar & detail lolos gerbang, tulis dan baca kategori/pemeliharaan 403', async () => {
    const lolos = await kirim('get', '/aset', ks).expect(200);
    expect(lolos.body).toMatchObject({ success: true, data: [], meta: { total: 0 } });
    await kirim('get', `/aset/${ID}`, ks).expect(200);
    await kirim('post', '/aset', ks).send({ kode_aset: 'A', nama_aset: 'B', id_kategori: ID }).expect(403);
    await kirim('patch', `/aset/${ID}`, ks).send({ nama_aset: 'B' }).expect(403);
    await kirim('delete', `/aset/${ID}`, ks).expect(403);
    await kirim('get', '/kategori', ks).expect(403);
    await kirim('get', `/aset/${ID}/pemeliharaan`, ks).expect(403);
    await kirim('post', `/aset/${ID}/pemeliharaan`, ks).send({ tanggal: '2026-11-04', jenis_pemeliharaan: 'SERVIS' }).expect(403);
  });

  it('POST /aset dengan badan tidak valid: 400 envelope per field, tanpa menyentuh database', async () => {
    const res = await kirim('post', '/aset', tu).send({ kode_aset: '', nama_aset: 'x', id_kategori: 'bukan-uuid', harga_perolehan: -1, id: 'x' }).expect(400);
    expect(res.body).toMatchObject({ success: false, message: 'Validasi gagal', data: null });
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['kode_aset', 'id_kategori', 'harga_perolehan', 'id']));
  });

  it('GET/PATCH/DELETE /aset/:id: id bukan UUID 400; kolom wajib null 400', async () => {
    await kirim('get', '/aset/bukan-uuid', tu).expect(400);
    await kirim('patch', '/aset/bukan-uuid', tu).send({ nama_aset: 'x' }).expect(400);
    await kirim('delete', '/aset/bukan-uuid', tu).expect(400);
    const res = await kirim('patch', `/aset/${ID}`, tu).send({ kode_aset: null, kondisi: null }).expect(400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['kode_aset', 'kondisi']));
  });

  it('POST /kategori dan /aset/:id/pemeliharaan dengan badan tidak valid: 400', async () => {
    const k = await kirim('post', '/kategori', tu).send({ kode_kategori: 'K'.repeat(21), nama_kategori: '' }).expect(400);
    expect(k.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['kode_kategori', 'nama_kategori']));
    const p = await kirim('post', `/aset/${ID}/pemeliharaan`, tu).send({ tanggal: '04-11-2026', jenis_pemeliharaan: 'x', biaya: -5 }).expect(400);
    expect(p.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['tanggal', 'biaya']));
    await kirim('post', '/aset/bukan-uuid/pemeliharaan', tu).send({ tanggal: '2026-11-04', jenis_pemeliharaan: 'x' }).expect(400);
  });
});
