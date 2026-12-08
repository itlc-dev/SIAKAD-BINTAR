import { BadRequestException, type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ok, paged } from '../src/common/api-result';
import { TokenService } from '../src/modules/auth/token.service';
import { PengaduanService } from '../src/modules/pengaduan/pengaduan.service';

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

describe('/pengaduan: gerbang akses & routing (tanpa database)', () => {
  let app: INestApplication;
  const siswa = token({ roles: [{ role: 'SISWA', jenjang: 'SMP' }] });
  const ortu = token({ roles: [{ role: 'ORANG_TUA', jenjang: 'SMP' }] });
  const bk = token({ roles: [{ role: 'GURU_BK', jenjang: 'SMP' }] });
  const aj = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SMP' }] });
  const ks = token({ roles: [{ role: 'KEPALA_SEKOLAH', jenjang: 'SMP' }] });
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SMP' }] });
  const sa = token({ jenjang: ['SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM'], roles: [{ role: 'SUPER_ADMIN', jenjang: null }] });
  const yayasan = token({ jenjang: [], roles: [{ role: 'YAYASAN', jenjang: null }] });

  const kirim = (metode: 'get' | 'post' | 'patch', url: string, t?: string, jenjang: string | null = 'SMP') => {
    let r = request(app.getHttpServer())[metode](`/api/v1/pengaduan${url}`);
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

    const svc = app.get(PengaduanService) as unknown as Record<string, unknown>;
    svc.daftar = async () => paged([], 1, 20, 0);
    svc.saya = async () => paged([], 1, 20, 0);
    svc.daftarYayasan = async () => paged([], 1, 20, 0);
    svc.detailYayasan = async () => ok({ id: ID, respon: [] });
    svc.tambahResponYayasan = async () => ok({ id: 'r-y1' }, 'Respon pengaduan berhasil dikirim');
    svc.ubahStatusYayasan = async () => ok({ id: ID }, 'Status pengaduan diperbarui');
    svc.detail = async () => ok({ id: ID, respon: [] });
    svc.buat = async () => ok({ id: ID }, 'Pengaduan berhasil dikirim');
    svc.tambahRespon = async () => ok({ id: 'r-1' }, 'Respon pengaduan berhasil dikirim');
    svc.ubahStatus = async () => ok({ id: ID }, 'Status pengaduan diperbarui');
    svc.eskalasi = async () => ok({ id: ID }, 'Pengaduan berhasil dieskalasi ke Yayasan');
  });
  afterAll(async () => app.close());

  const semuaUnit = [
    ['get', ''],
    ['get', '/saya'],
    ['get', `/${ID}`],
    ['post', ''],
    ['post', `/${ID}/respon`],
    ['patch', `/${ID}/status`],
    ['post', `/${ID}/eskalasi`],
  ] as const;

  it.each([...semuaUnit, ['get', '/yayasan'] as const])('%s %s tanpa token: 401 envelope', async (metode, url) => {
    const res = await kirim(metode, url, undefined, url === '/yayasan' ? null : 'SMP').expect(401);
    expect(res.body).toMatchObject({ success: false, data: null });
  });

  it.each(semuaUnit)('%s %s tanpa X-Jenjang: 403', async (metode, url) => {
    const res = await kirim(metode, url, aj, null).expect(403);
    expect(res.body.message).toBe('Header X-Jenjang wajib dikirim');
  });

  it('route /pengaduan/yayasan* [Y] berjalan TANPA X-Jenjang untuk YAYASAN dan SUPER_ADMIN; menolak role unit dan menolak YAYASAN di route unit', async () => {
    const lolosSa = await kirim('get', '/yayasan', sa, null).expect(200);
    expect(lolosSa.body).toMatchObject({ success: true, data: [], meta: { total: 0 } });
    await kirim('get', '/yayasan', yayasan, null).expect(200);
    await kirim('get', `/yayasan/SMP/${ID}`, yayasan, null).expect(200);
    await kirim('post', `/yayasan/SMP/${ID}/respon`, yayasan, null).send({ isi_respon: 'Tanggapan pengurus yayasan' }).expect(201);
    await kirim('patch', `/yayasan/SMP/${ID}/status`, yayasan, null).send({ status: 'SELESAI' }).expect(200);
    await kirim('get', `/yayasan/PAUD/${ID}`, yayasan, null).expect(400);

    // YAYASAN tidak boleh menembus route @JenjangScope() milik unit
    await kirim('get', '', yayasan, 'SMP').expect(403);
    await kirim('get', `/${ID}`, yayasan, 'SMP').expect(403);

    await kirim('get', '/yayasan', aj, null).expect(403);
    await kirim('get', `/yayasan/SMP/${ID}`, aj, null).expect(403);
    await kirim('get', '/yayasan', bk, null).expect(403);
    await kirim('get', '/yayasan', ks, null).expect(403);
    await kirim('get', '/yayasan', siswa, null).expect(403);
  });

  it('SISWA & ORANG_TUA lolos POST /pengaduan, GET /pengaduan/saya, dan GET /pengaduan/:id; ditolak pada route penangan', async () => {
    await kirim('get', '/saya', siswa).expect(200);
    await kirim('get', '/saya', ortu).expect(200);
    await kirim('get', `/${ID}`, siswa).expect(200);
    await kirim('post', '', siswa)
      .send({ jenis_pengaduan: 'AKADEMIK', tujuan_pengaduan: 'BK', subjek: 'Keluhan belajar', isi_pengaduan: 'Isi keluhan siswa.' })
      .expect(201);

    await kirim('get', '', siswa).expect(403);
    await kirim('post', `/${ID}/respon`, siswa).send({ isi_respon: 'x' }).expect(403);
    await kirim('patch', `/${ID}/status`, siswa).send({ status: 'SELESAI' }).expect(403);
    await kirim('post', `/${ID}/eskalasi`, siswa).send({ alasan: 'eskalasi' }).expect(403);
  });

  it('KEPALA_SEKOLAH hanya baca (ADM-39): GET /pengaduan & GET /:id 200; respon/status/eskalasi 403', async () => {
    await kirim('get', '', ks).expect(200);
    await kirim('get', `/${ID}`, ks).expect(200);
    await kirim('post', `/${ID}/respon`, ks).send({ isi_respon: 'Balas' }).expect(403);
    await kirim('patch', `/${ID}/status`, ks).send({ status: 'SELESAI' }).expect(403);
    await kirim('post', `/${ID}/eskalasi`, ks).send({ alasan: 'Alasan cukup panjang' }).expect(403);
  });

  it('GURU_BK & ADMIN_JENJANG lolos kelola; GURU biasa ditolak semua route pengaduan', async () => {
    await kirim('get', '', bk).expect(200);
    await kirim('post', `/${ID}/respon`, bk).send({ isi_respon: 'Ditindaklanjuti' }).expect(201);
    await kirim('patch', `/${ID}/status`, aj).send({ status: 'DIPROSES' }).expect(200);
    await kirim('post', `/${ID}/eskalasi`, bk).send({ alasan: 'Perlu penanganan yayasan' }).expect(200);

    await kirim('get', '', guru).expect(403);
    await kirim('get', '/saya', guru).expect(403);
    await kirim('get', `/${ID}`, guru).expect(403);
  });

  it('SUPER_ADMIN lolos detail, respon, dan ubah status di unit mana pun dengan X-Jenjang', async () => {
    await kirim('get', `/${ID}`, sa, 'SMP').expect(200);
    await kirim('post', `/${ID}/respon`, sa, 'SMP').send({ isi_respon: 'Tanggapan pengurus yayasan' }).expect(201);
    await kirim('patch', `/${ID}/status`, sa, 'SMP').send({ status: 'SELESAI', prioritas: 'TINGGI' }).expect(200);
  });

  it('validasi DTO dan UUID: input tidak valid ditolak 400 dengan envelope errors', async () => {
    await kirim('get', '/bukan-uuid', aj).expect(400);
    await kirim('get', '/yayasan?jenjang=PAUD', sa, null).expect(400);
    await kirim('get', '?status=TIDAK_SAH', aj).expect(400);

    const badCreate = await kirim('post', '', siswa)
      .send({ jenis_pengaduan: 'A', tujuan_pengaduan: 'DIREKTUR', subjek: 'ab', isi_pengaduan: 'abc', id_pelapor: ID })
      .expect(400);
    expect(badCreate.body.errors.map((e: { field: string }) => e.field)).toEqual(
      expect.arrayContaining(['jenis_pengaduan', 'tujuan_pengaduan', 'subjek', 'isi_pengaduan', 'id_pelapor']),
    );

    // tipe_respon ESKALASI tidak boleh dikirim lewat /respon (khusus /eskalasi)
    await kirim('post', `/${ID}/respon`, bk).send({ isi_respon: 'Tes', tipe_respon: 'ESKALASI' }).expect(400);
    await kirim('patch', `/${ID}/status`, aj).send({ status: 'SELESAI', id_penanganan: 'bukan-uuid' }).expect(400);
    await kirim('post', `/${ID}/eskalasi`, aj).send({ alasan: 'ok' }).expect(400);
  });
});
