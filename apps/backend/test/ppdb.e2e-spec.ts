import { BadRequestException, type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AccessTokenPayload } from '@siakad/shared-types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { FiturDikunciGuard } from '../src/common/guards/fitur-dikunci.guard';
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
  new TokenService().signAccess({ sub: 'u-1', jenjang: ['SMKTR'], roles: [], ...p }).token;
const ID = '11111111-1111-4111-8111-111111111111';

describe('modul ppdb: gerbang akses dan validasi (tanpa database)', () => {
  let app: INestApplication;
  const aj = token({ roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SMKTR' }] });
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SMKTR' }] });
  const tu = token({ roles: [{ role: 'STAF_TU', jenjang: 'SMKTR' }] });
  const siswa = token({ roles: [{ role: 'SISWA', jenjang: 'SMKTR' }] });
  const auth = (t: string, jenjang = 'SMKTR') => ({ Authorization: `Bearer ${t}`, 'X-Jenjang': jenjang });
  const http = () => request(app.getHttpServer());

  // Sprint MVP (F3-14): fitur ini DIKUNCI (503). Uji gerbang di bawah tetap menjaga kodenya untuk saat dibuka lagi,
  // jadi guard kunci dilewati khusus di blok ini. Kuncinya sendiri diuji di blok "terkunci" paling bawah.
  const asliKunci = FiturDikunciGuard.prototype.canActivate;
  beforeAll(async () => {
    FiturDikunciGuard.prototype.canActivate = () => true;
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => {
    FiturDikunciGuard.prototype.canActivate = asliKunci;
    await app.close();
  });

  describe('route admin', () => {
    const rute: [string, string][] = [
      ['get', '/ppdb/periode/semua'],
      ['post', '/ppdb/periode'],
      ['patch', `/ppdb/periode/${ID}`],
      ['get', '/ppdb/pendaftar'],
      ['get', `/ppdb/pendaftar/${ID}`],
      ['get', `/ppdb/pendaftar/${ID}/nik`],
      ['post', `/ppdb/pendaftar/${ID}/seleksi`],
      ['post', `/ppdb/pendaftar/${ID}/finalisasi`],
      ['patch', `/ppdb/berkas/${ID}/verifikasi`],
    ];

    it.each(rute)('%s %s tanpa token: 401', async (metode, url) => {
      await (http() as never as Record<string, (u: string) => request.Test>)[metode]!(`/api/v1${url}`).set('X-Jenjang', 'SMKTR').expect(401);
    });

    it.each(rute)('%s %s tanpa X-Jenjang: 403', async (metode, url) => {
      const res = await (http() as never as Record<string, (u: string) => request.Test>)[metode]!(`/api/v1${url}`).set('Authorization', `Bearer ${aj}`).expect(403);
      expect(res.body.message).toBe('Header X-Jenjang wajib dikirim');
    });

    it.each(rute)('%s %s: GURU, STAF_TU, dan SISWA ditolak (hanya ADMIN_JENJANG dan SUPER_ADMIN)', async (metode, url) => {
      for (const t of [guru, tu, siswa]) {
        await (http() as never as Record<string, (u: string) => request.Test>)[metode]!(`/api/v1${url}`).set(auth(t)).send({}).expect(403);
      }
    });

    it('admin jenjang lain: 403 (jenjang yang bukan haknya)', async () => {
      const res = await http().get('/api/v1/ppdb/pendaftar').set(auth(aj, 'SD')).expect(403);
      expect(res.body.message).toBe('Anda tidak memiliki akses ke jenjang ini');
    });

    it('POST /ppdb/periode tidak valid: 400 dengan errors per field', async () => {
      const res = await http().post('/api/v1/ppdb/periode').set(auth(aj)).send({
        tahun_ajaran: '2026', tgl_buka: '1 Januari', kuota: -1, id_unit_jenjang: ID,
        persyaratan: [{ jenis_berkas: 'kk spasi', nama: '', wajib: 'ya' }],
      }).expect(400);
      const fields = res.body.errors.map((e: { field: string }) => e.field);
      expect(fields).toEqual(expect.arrayContaining(['tahun_ajaran', 'nama_periode', 'tgl_buka', 'tgl_tutup', 'kuota', 'persyaratan', 'id_unit_jenjang']));
    });

    it('PATCH periode: status di luar daftar ditolak; :id bukan UUID ditolak', async () => {
      await http().patch(`/api/v1/ppdb/periode/${ID}`).set(auth(aj)).send({ status: 'BUKA' }).expect(400);
      await http().patch('/api/v1/ppdb/periode/bukan-uuid').set(auth(aj)).send({}).expect(400);
    });

    it('seleksi: hasil wajib dan harus dari daftar; nilai 0-100 dengan maksimal 2 desimal', async () => {
      const url = `/api/v1/ppdb/pendaftar/${ID}/seleksi`;
      await http().post(url).set(auth(aj)).send({}).expect(400);
      await http().post(url).set(auth(aj)).send({ hasil: 'LULUS' }).expect(400);
      await http().post(url).set(auth(aj)).send({ hasil: 'DITERIMA', nilai_seleksi: 101 }).expect(400);
      await http().post(url).set(auth(aj)).send({ hasil: 'DITERIMA', nilai_seleksi: 80.123 }).expect(400);
    });

    it('verifikasi berkas: status harus dari daftar', async () => {
      const url = `/api/v1/ppdb/berkas/${ID}/verifikasi`;
      await http().patch(url).set(auth(aj)).send({}).expect(400);
      await http().patch(url).set(auth(aj)).send({ status_verifikasi: 'OK' }).expect(400);
    });

    it('finalisasi: nis wajib; nisn 10 digit; field tak dikenal ditolak', async () => {
      const url = `/api/v1/ppdb/pendaftar/${ID}/finalisasi`;
      await http().post(url).set(auth(aj)).send({}).expect(400);
      await http().post(url).set(auth(aj)).send({ nis: '1', nisn: '123' }).expect(400);
      await http().post(url).set(auth(aj)).send({ nis: '1', id_user: ID }).expect(400);
    });

    it('GET pendaftar: filter status di luar daftar dan limit berlebih ditolak', async () => {
      await http().get('/api/v1/ppdb/pendaftar?status=LULUS').set(auth(aj)).expect(400);
      await http().get('/api/v1/ppdb/pendaftar?limit=1000').set(auth(aj)).expect(400);
      await http().get('/api/v1/ppdb/pendaftar/bukan-uuid').set(auth(aj)).expect(400);
    });
  });

  describe('route publik (tanpa token)', () => {
    it('GET /ppdb/periode: tidak butuh token; filter jenjang harus valid', async () => {
      const res = await http().get('/api/v1/ppdb/periode?jenjang=XX').expect(400);
      expect(res.body.errors[0].field).toBe('jenjang');
    });

    it('POST /ppdb/pendaftar: tidak butuh token; isian tidak valid memberi errors per field (tanpa menyentuh database)', async () => {
      const res = await http().post('/api/v1/ppdb/pendaftar').send({
        id_ppdb_periode: 'x', nama_lengkap: '', nik: '123', nisn: '12', tanggal_lahir: '17-05-2012', jenis_kelamin: 'X', no_hp_ortu: '021123',
      }).expect(400);
      const fields = res.body.errors.map((e: { field: string }) => e.field);
      expect(fields).toEqual(expect.arrayContaining([
        'id_ppdb_periode', 'nama_lengkap', 'nik', 'nisn', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin', 'agama', 'alamat', 'no_hp_ortu',
      ]));
    });

    it('POST /ppdb/pendaftar menolak field yang tidak dikenal (mis. status_pendaftaran dan id_alumni_internal)', async () => {
      const res = await http().post('/api/v1/ppdb/pendaftar').send({ status_pendaftaran: 'DITERIMA', id_alumni_internal: ID }).expect(400);
      const fields = res.body.errors.map((e: { field: string }) => e.field);
      expect(fields).toEqual(expect.arrayContaining(['status_pendaftaran', 'id_alumni_internal']));
    });

    it('GET /ppdb/pendaftar/lacak dijawab sebagai lacak (bukan :id): tanpa query = 400 per field, bukan galat UUID', async () => {
      const res = await http().get('/api/v1/ppdb/pendaftar/lacak').expect(400);
      const fields = res.body.errors.map((e: { field: string }) => e.field);
      expect(fields).toEqual(expect.arrayContaining(['no_pendaftaran', 'tanggal_lahir']));
    });

    it('lacak dengan tanggal salah format: 400', async () => {
      await http().get('/api/v1/ppdb/pendaftar/lacak?no_pendaftaran=PPDB-2627-SMKTR-00001&tanggal_lahir=17/05/2012').expect(400);
    });

    it('POST /ppdb/pendaftar/:id/berkas: :id bukan UUID = 400, tidak butuh token', async () => {
      await http().post('/api/v1/ppdb/pendaftar/bukan-uuid/berkas').expect(400);
    });
  });
});

describe('F3-14: fitur terkunci', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });
  afterAll(async () => app.close());

  it('route ditolak 503 FITUR_DALAM_PENGEMBANGAN sebelum auth, tanpa menyentuh database', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/ppdb/periode').set({}).expect(503);
    expect(res.body).toMatchObject({ success: false, message: 'Fitur ini sedang dalam pengembangan', kode: 'FITUR_DALAM_PENGEMBANGAN' });
  });
});
