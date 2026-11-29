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
import { PerpustakaanController } from '../src/modules/perpustakaan/perpustakaan.controller';
import { PerpustakaanService } from '../src/modules/perpustakaan/perpustakaan.service';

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

const stubSvc = {
  ringkasan: async () => ok({ total_judul: 0 }),
  daftarKategori: async () => paged([], 1, 50, 0),
  buatKategori: async () => ok({ id: ID }),
  ubahKategori: async () => ok({ id: ID }),
  hapusKategori: async () => ok({ id: ID }),
  daftarBuku: async () => paged([], 1, 20, 0),
  detailBuku: async () => ok({ id: ID, eksemplar: [] }),
  buatBuku: async () => ok({ id: ID }),
  ubahBuku: async () => ok({ id: ID }),
  tambahEksemplar: async () => ok({ id: ID }),
  cariEksemplarByKode: async () => ok({ id: ID }),
  ubahEksemplar: async () => ok({ id: ID }),
  importBuku: async () => ok({ berhasil: 1, eksemplar_dibuat: 0, gagal: [] }),
  daftarPeminjam: async () => ok([{ id_user: ID, username: 'smp.s0004', nama_lengkap: 'Siswa Uji', kode_jenjang: 'SMP', jenjang_akses: ['SMP'], roles: ['SISWA'], pinjaman_aktif: 0 }]),
  peminjamanSaya: async () => paged([], 1, 20, 0),
  daftarPeminjaman: async () => paged([], 1, 20, 0),
  bebasPustaka: async () => ok({ bebas_pustaka: true }),
  pinjam: async () => ok({ id: ID }),
  kembali: async () => ok({ id: ID }),
};

@Module({
  controllers: [PerpustakaanController],
  providers: [
    TokenService,
    { provide: PerpustakaanService, useValue: stubSvc },
    { provide: APP_GUARD, useClass: FiturDikunciGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: JenjangScopeGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
class PerpustakaanE2eAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(JenjangMiddleware).forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}

describe('/perpustakaan: gerbang akses Perpustakaan Yayasan [Y] & validasi (tanpa database)', () => {
  let app: INestApplication;
  const pustakawan = token({ jenjang: [], roles: [{ role: 'PUSTAKAWAN', jenjang: null }] });
  const tu = token({ roles: [{ role: 'STAF_TU', jenjang: 'SMP' }] });
  const ks = token({ roles: [{ role: 'KEPALA_SEKOLAH', jenjang: 'SMP' }] });
  const siswa = token({ roles: [{ role: 'SISWA', jenjang: 'SMP' }] });
  const guru = token({ roles: [{ role: 'GURU', jenjang: 'SMP' }] });

  const kirim = (metode: 'get' | 'post' | 'patch' | 'delete', url: string, t?: string, jenjang?: string) => {
    let r = request(app.getHttpServer())[metode](`/api/v1/perpustakaan${url}`);
    if (t) r = r.set('Authorization', `Bearer ${t}`);
    if (jenjang) r = r.set('X-Jenjang', jenjang);
    return r;
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [PerpustakaanE2eAppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  it('tanpa token ditolak 401; OPAC (buku, kategori, peminjaman/saya) terbuka bagi semua user login tanpa X-Jenjang', async () => {
    await kirim('get', '/buku').expect(401);
    await kirim('get', '/peminjaman/saya').expect(401);

    await kirim('get', '/kategori', siswa).expect(200);
    await kirim('get', '/buku', siswa).expect(200);
    await kirim('get', `/buku/${ID}`, guru).expect(200);
    await kirim('get', '/peminjaman/saya', siswa).expect(200);
    await kirim('get', '/peminjaman/saya', guru).expect(200);
  });

  it('role global PUSTAKAWAN mengelola katalog & sirkulasi TANPA X-Jenjang; STAF_TU dengan X-Jenjang; SISWA/GURU ditolak 403', async () => {
    await kirim('get', '/ringkasan', pustakawan).expect(200);
    await kirim('post', '/kategori', pustakawan).send({ kode_kategori: 'IPA', nama_kategori: 'Sains' }).expect(201);
    await kirim('post', '/buku', pustakawan).send({ id_kategori: ID, judul: 'Biologi' }).expect(201);
    await kirim('post', `/buku/${ID}/eksemplar`, pustakawan).send({ kode_eksemplar: 'BK-01' }).expect(201);
    await kirim('get', '/eksemplar/cari?kode=BK-001/1', pustakawan).expect(200);
    await kirim('get', '/eksemplar/kode/BK-01', pustakawan).expect(200);
    await kirim('get', '/peminjam?q=siswa&jenjang=SMP&limit=10', pustakawan).expect(200);
    await kirim('patch', `/buku/${ID}`, pustakawan)
      .send({ id_kategori: ID, judul: 'Biologi', isbn: null, pengarang: null, penerbit: null, tahun_terbit: null, lokasi_rak: null })
      .expect(200);
    await kirim('post', '/pinjam', pustakawan).send({ id_peminjam: ID, id_eksemplar: ID }).expect(201);
    await kirim('post', `/peminjaman/${ID}/kembali`, pustakawan).send({}).expect(200);
    await kirim('post', `/peminjaman/${ID}/kembali`, pustakawan).send({ kondisi: 'HILANG', catatan: 'Hilang' }).expect(200);
    await kirim('get', `/bebas-pustaka/${ID}`, pustakawan).expect(200);

    // STAF_TU dari portal unit dengan X-Jenjang juga lolos
    await kirim('get', '/peminjam?q=guru', tu, 'SMP').expect(200);
    await kirim('post', '/pinjam', tu, 'SMP').send({ id_peminjam: ID, kode_eksemplar: 'BK-01' }).expect(201);
    // KEPALA_SEKOLAH hanya baca (peminjam, peminjaman, ringkasan, bebas-pustaka)
    await kirim('get', '/peminjam?q=siswa', ks, 'SMP').expect(200);
    await kirim('get', '/peminjaman', ks, 'SMP').expect(200);
    await kirim('post', '/pinjam', ks, 'SMP').send({ id_peminjam: ID, kode_eksemplar: 'BK-01' }).expect(403);

    // SISWA & GURU ditolak pada route pengelola
    await kirim('get', '/peminjam?q=a', siswa).expect(403);
    await kirim('get', '/eksemplar/cari?kode=BK-01', siswa).expect(403);
    await kirim('get', '/peminjaman', siswa).expect(403);
    await kirim('post', '/buku', siswa).send({ id_kategori: ID, judul: 'X' }).expect(403);
    await kirim('post', '/pinjam', guru, 'SMP').send({ id_peminjam: ID, id_eksemplar: ID }).expect(403);
  });

  it('validasi DTO & UUID menolak input tidak valid dengan 400', async () => {
    await kirim('get', '/buku/bukan-uuid', siswa).expect(400);
    await kirim('get', '/eksemplar/cari?kode=x', pustakawan).expect(400);
    await kirim('get', '/peminjam?jenjang=TIDAK_ADA', pustakawan).expect(400);
    await kirim('get', '/peminjam?limit=99', pustakawan).expect(400);
    await kirim('post', '/kategori', pustakawan).send({ kode_kategori: 'spasi salah', nama_kategori: 'a' }).expect(400);
    await kirim('post', '/buku', pustakawan).send({ id_kategori: 'bukan-uuid', judul: '', jumlah_tersedia: 99 }).expect(400);
    await kirim('patch', `/eksemplar/${ID}`, pustakawan).send({ status: 'DIPINJAM' }).expect(400);
    await kirim('post', '/pinjam', pustakawan).send({ id_peminjam: ID, tgl_wajib_kembali: '29-11-2026' }).expect(400);
  });
});
