import { BadRequestException, type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JENJANG_LIST, type AccessTokenPayload, type DashboardYayasanResponse, type Jenjang, type LaporanKeuanganYayasanResponse } from '@siakad/shared-types';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ok } from '../src/common/api-result';
import { TokenService } from '../src/modules/auth/token.service';
import { YayasanService } from '../src/modules/yayasan/yayasan.service';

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
  new TokenService().signAccess({ sub: 'u-sa', jenjang: ['SD'], roles: [], ...p }).token;

const contohDashboard: DashboardYayasanResponse = {
  diperbarui_pada: '2026-11-28T03:25:00.000Z',
  ringkasan: {
    total_siswa_aktif: 100,
    total_guru: 20,
    total_staf: 5,
    pendapatan_bulan_ini: '15000000',
    total_tunggakan: '2000000',
    rata_kehadiran_persen: 94.5,
  },
  per_jenjang: JENJANG_LIST.map((j) => ({
    jenjang: j,
    nama_jenjang: j,
    siswa_aktif: 0,
    guru_aktif: 0,
    staf_aktif: 0,
    pendapatan_bulan_ini: '0',
    total_tunggakan: '0',
    kehadiran_persen: null,
  })),
  ppdb: {
    total_pendaftar: 0,
    diterima: 0,
    ditolak: 0,
    per_jenjang: JENJANG_LIST.map((j) => ({ jenjang: j, nama_jenjang: j, total_pendaftar: 0, diterima: 0, ditolak: 0 })),
  },
  ringkasan_sistem: { total_user_aktif: 30, audit_log_24_jam: 12 },
};

const contohLaporan: LaporanKeuanganYayasanResponse = {
  tahun: 2026,
  dari: '2026-01-01',
  sampai: '2026-12-31',
  diperbarui_pada: '2026-11-28T03:25:00.000Z',
  ringkasan: { total_pendapatan: '50000000', total_tunggakan: '3000000', total_siswa_menunggak: 5, jumlah_transaksi: 25 },
  per_jenjang: JENJANG_LIST.map((j) => ({
    jenjang: j,
    nama_jenjang: j,
    pendapatan: '0',
    tunggakan: '0',
    siswa_menunggak: 0,
    jumlah_transaksi: 0,
  })),
  tren_bulanan: [
    {
      bulan: '2026-01',
      total: '0',
      per_jenjang: Object.fromEntries(JENJANG_LIST.map((j) => [j, '0'])) as Record<Jenjang, string>,
    },
  ],
};

describe('Route Portal Yayasan: /dashboard/yayasan & /keuangan/laporan/yayasan (tanpa DB)', () => {
  let app: INestApplication;
  const server = () => app.getHttpServer();

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(YayasanService)
      .useValue({
        dashboard: async () => ok(contohDashboard),
        laporanKeuangan: async () => ok(contohLaporan),
      })
      .compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(validationPipe);
    await app.init();
  });
  afterAll(async () => app.close());

  it('tanpa token ditolak 401 untuk kedua route yayasan', async () => {
    await request(server()).get('/api/v1/dashboard/yayasan').expect(401);
    await request(server()).get('/api/v1/keuangan/laporan/yayasan').expect(401);
  });

  it.each(['ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'BENDAHARA', 'KASIR', 'GURU', 'SISWA', 'DEVELOPER'] as const)(
    'role %s ditolak 403 pada kedua route yayasan',
    async (role) => {
      const t = token({ roles: [{ role, jenjang: role === 'DEVELOPER' ? null : 'SD' }] });
      await request(server()).get('/api/v1/dashboard/yayasan').set('Authorization', `Bearer ${t}`).expect(403);
      await request(server()).get('/api/v1/keuangan/laporan/yayasan').set('Authorization', `Bearer ${t}`).expect(403);
    },
  );

  it('SUPER_ADMIN lolos 200 TANPA header X-Jenjang dan tidak bentrok dengan route jenjang', async () => {
    const sa = token({ roles: [{ role: 'SUPER_ADMIN', jenjang: null }] });

    const r1 = await request(server())
      .get('/api/v1/dashboard/yayasan')
      .set('Authorization', `Bearer ${sa}`)
      .expect(200);
    expect(r1.body.success).toBe(true);
    expect(r1.body.data.ringkasan.total_siswa_aktif).toBe(100);

    const r2 = await request(server())
      .get('/api/v1/keuangan/laporan/yayasan?tahun=2026&dari=2026-01-01&sampai=2026-06-30')
      .set('Authorization', `Bearer ${sa}`)
      .expect(200);
    expect(r2.body.success).toBe(true);
    expect(r2.body.data.ringkasan.total_pendapatan).toBe('50000000');

    // Route jenjang tetap mewajibkan X-Jenjang (tidak rusak oleh YayasanController)
    await request(server())
      .get('/api/v1/dashboard/jenjang')
      .set('Authorization', `Bearer ${sa}`)
      .expect(403);
  });

  it('query laporan keuangan yang tidak valid ditolak 400 oleh ValidationPipe', async () => {
    const sa = token({ roles: [{ role: 'SUPER_ADMIN', jenjang: null }] });
    await request(server())
      .get('/api/v1/keuangan/laporan/yayasan?tahun=1990')
      .set('Authorization', `Bearer ${sa}`)
      .expect(400);
    await request(server())
      .get('/api/v1/keuangan/laporan/yayasan?dari=2026/01/01')
      .set('Authorization', `Bearer ${sa}`)
      .expect(400);
  });
});
