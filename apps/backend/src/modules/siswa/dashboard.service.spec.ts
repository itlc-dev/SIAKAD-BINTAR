import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../common/guards/access';
import { DashboardService } from './dashboard.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: [] as string[] };
const user = (...roles: AuthUser['roles']): AuthUser => ({ sub: 'u-1', jenjang: ['SMKTR'], roles });

const hasilSql = { tahun_ajaran: '2026/2027', semester: 'Semester Ganjil', dasar_rincian: 'PEMINATAN', rincian: [], belum_ditempatkan: 0 };

function buat(jenjang = 'SMKTR', mockTx: Baris = {}) {
  const log: { sql: string[]; nilai: unknown[][]; aktor: unknown[] } = { sql: [], nilai: [], aktor: [] };
  const tx = {
    $queryRaw: async (strings: TemplateStringsArray, ...nilai: unknown[]) => {
      const sql = strings.join('?');
      log.sql.push(sql);
      log.nilai.push(nilai);
      if (sql.includes('fn_dashboard_jenjang')) return [{ hasil: hasilSql }];
      if (sql.includes('v_konflik_absensi')) return mockTx.konflik ?? [];
      if (sql.includes('FROM tagihan_spp')) return mockTx.sisaSpp !== undefined ? [{ sisa: mockTx.sisaSpp }] : [];
      return [];
    },
    ...mockTx,
  };
  const tenant = {
    jenjang,
    transaksi: async (a: unknown, fn: (t: Baris) => Promise<unknown>) => { log.aktor.push(a); return fn(tx); },
  };
  return { svc: new DashboardService(tenant as never), log };
}

describe('DashboardService.jenjang', () => {
  it('memanggil fn_dashboard_jenjang dalam transaksi aktor dan menambahkan kode unit', async () => {
    const { svc, log } = buat('SMKBM');
    const r = await svc.jenjang(user({ role: 'ADMIN_JENJANG', jenjang: 'SMKBM' }), aktor);
    expect(log.aktor).toEqual([aktor]);
    expect(log.sql[0]).toContain('fn_dashboard_jenjang');
    expect(r.data).toMatchObject({ jenjang: 'SMKBM', tahun_ajaran: '2026/2027', dasar_rincian: 'PEMINATAN' });
  });

  it.each([
    ['ADMIN_JENJANG saja: tanpa angka eksekutif', [{ role: 'ADMIN_JENJANG', jenjang: 'SMKTR' }], false],
    ['KEPALA_SEKOLAH: dengan angka eksekutif', [{ role: 'KEPALA_SEKOLAH', jenjang: 'SMKTR' }], true],
    ['SUPER_ADMIN (global): dengan angka eksekutif', [{ role: 'SUPER_ADMIN', jenjang: null }], true],
    ['AJ + KS sekaligus: gabungan kedua kolom', [{ role: 'ADMIN_JENJANG', jenjang: 'SMKTR' }, { role: 'KEPALA_SEKOLAH', jenjang: 'SMKTR' }], true],
    ['KS di sekolah LAIN tidak berlaku di sini', [{ role: 'ADMIN_JENJANG', jenjang: 'SMKTR' }, { role: 'KEPALA_SEKOLAH', jenjang: 'SMKBM' }], false],
  ] as const)('%s', async (_nama, roles, eksekutif) => {
    const { svc, log } = buat('SMKTR');
    await svc.jenjang(user(...roles), aktor);
    expect(log.nilai[0]).toEqual([eksekutif]);
  });
});

describe('DashboardService.guru (F5-20)', () => {
  it('menolak 403 bila akun tidak terhubung ke data guru di jenjang aktif', async () => {
    const { svc } = buat('SD', {
      guru: { findFirst: async () => null },
      semester: { findFirst: async () => null },
    });
    await expect(svc.guru(user({ role: 'GURU', jenjang: 'SD' }), aktor)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('mengembalikan pengampu, rombel wali + konflik absensi, serta jadwal hari ini teragregasi', async () => {
    const { svc } = buat('SD', {
      guru: { findFirst: async () => ({ id: 'g-1', nama_lengkap: 'Budi Santoso' }) },
      semester: { findFirst: async () => ({ id: 'sem-1', nama: 'Semester Ganjil', tahun_ajaran: { nama: '2026/2027' } }) },
      pengampuMapel: {
        findMany: async () => [
          { id: 'pm-1', rombel: { id: 'rb-1', nama_rombel: '6A', jumlah_siswa: 28 }, mata_pelajaran: { kode_mapel: 'MAT', nama_mapel: 'Matematika' } },
          { id: 'pm-2', rombel: { id: 'rb-1', nama_rombel: '6A', jumlah_siswa: 28 }, mata_pelajaran: { kode_mapel: 'IPA', nama_mapel: 'IPAS' } },
        ],
      },
      rombel: { findMany: async () => [{ id: 'rb-1', nama_rombel: '6A', jumlah_siswa: 28 }] },
      jadwalPelajaran: {
        findMany: async () => [
          {
            id: 'jd-1',
            slot_jam: { jam_ke: 1, jam_mulai: new Date('1970-01-01T07:30:00.000Z'), jam_selesai: new Date('1970-01-01T08:10:00.000Z') },
            pengampu: { mata_pelajaran: { kode_mapel: 'MAT', nama_mapel: 'Matematika' } },
            guru: { nama_lengkap: 'Budi Santoso' },
            rombel: { nama_rombel: '6A' },
            ruangan: { nama_ruangan: 'R-01' },
          },
        ],
      },
      penilaianSumatif: { groupBy: async () => [{ id_pengampu: 'pm-1', _count: { _all: 56 } }] },
      raporIntrakurikuler: { groupBy: async () => [{ id_pengampu: 'pm-1', _count: { _all: 28 } }] },
      absensiHarian: { groupBy: async () => [{ id_rombel: 'rb-1', _count: { _all: 27 } }] },
      raporCatatan: {
        groupBy: async () => [
          { id_rombel: 'rb-1', status_rapor: 'DRAFT', _count: { _all: 20 } },
          { id_rombel: 'rb-1', status_rapor: 'DIAJUKAN', _count: { _all: 8 } },
        ],
      },
      konflik: [{ id_rombel: 'rb-1', jumlah: 2 }],
    });

    const r = await svc.guru(user({ role: 'WALI_KELAS', jenjang: 'SD' }), aktor);
    expect(r.data.ringkasan).toMatchObject({
      total_pengampu: 2,
      total_rombel_diampu: 1,
      total_siswa_diampu: 28,
      total_rombel_wali: 1,
    });
    expect(r.data.pengampu[0]).toMatchObject({ id_pengampu: 'pm-1', nilai_sumatif_terisi: 56, rapor_selesai: 28 });
    expect(r.data.rombel_wali[0]).toMatchObject({
      absensi_hari_ini_tercatat: 27,
      konflik_absensi_hari_ini: 2,
      rapor_draft: 20,
      rapor_diajukan: 8,
      rapor_disetujui: 0,
    });
  });
});

describe('DashboardService.siswa & ringkas (F5-20)', () => {
  const baseSiswaTx = (ov: Baris = {}) => ({
    siswa: { findFirst: async () => ({ id: 's-1', nis: '2026001', nisn: '0012345678', nama_lengkap: 'Ani Lestari' }) },
    semester: { findFirst: async () => ({ id: 'sem-1', nama: 'Semester Ganjil', tahun_ajaran: { kode: '2026/2027', nama: '2026/2027' } }) },
    penempatanSiswa: {
      findFirst: async () => ({
        rombel: { id: 'rb-1', nama_rombel: '6A', kelas: { nama_kelas: 'Kelas 6' }, wali_kelas: { nama_lengkap: 'Ibu Sari' } },
      }),
    },
    absensiHarian: {
      groupBy: async () => [
        { status_kehadiran: 'HADIR', _count: { _all: 18 } },
        { status_kehadiran: 'SAKIT', _count: { _all: 2 } },
      ],
    },
    tagihanSpp: {
      findMany: async () => [
        { sisa_tagihan: '350000', tgl_jatuh_tempo: new Date('2026-11-10T00:00:00.000Z') },
        { sisa_tagihan: '150000', tgl_jatuh_tempo: new Date('2026-12-10T00:00:00.000Z') },
      ],
    },
    periodeUjian: { findFirst: async () => ({ id: 'pu-1', jenis_ujian: 'PAS' }) },
    jadwalPelajaran: { findMany: async () => [] },
    raporCatatan: { findFirst: async () => ({ status_rapor: 'DRAFT' }) },
    raporIntrakurikuler: { findMany: async () => [{ nilai_akhir_angka: 88 }, { nilai_akhir_angka: 92 }] },
    hakAksesKartuUjian: { findFirst: async () => ({ status_akses: 'BLOCKED', batas_waktu_sementara: null }) },
    ...ov,
  });

  it('menyembunyikan rata_rata_nilai bila status_rapor masih DRAFT dan menampilkannya saat DISETUJUI', async () => {
    const { svc: svcDraft } = buat('SD', baseSiswaTx({ raporCatatan: { findFirst: async () => ({ status_rapor: 'DRAFT' }) } }));
    const resDraft = await svcDraft.siswa({ sub: 'u-1', jenjang: ['SD'], roles: [{ role: 'SISWA', jenjang: 'SD' }] }, aktor);
    expect(resDraft.data.rapor_semester_ini?.rata_rata_nilai).toBeNull();
    expect(resDraft.data.tagihan).toEqual({ jumlah_belum_lunas: 2, total_tunggakan: '500000', jatuh_tempo_terdekat: '2026-11-10' });
    expect(resDraft.data.presensi_bulan_ini.persen_hadir).toBe(90);

    const { svc: svcOk } = buat('SD', baseSiswaTx({ raporCatatan: { findFirst: async () => ({ status_rapor: 'DISETUJUI' }) } }));
    const resOk = await svcOk.siswa({ sub: 'u-1', jenjang: ['SD'], roles: [{ role: 'SISWA', jenjang: 'SD' }] }, aktor);
    expect(resOk.data.rapor_semester_ini?.rata_rata_nilai).toBe(90);
    expect(resOk.data.rapor_semester_ini?.spp_lunas).toBe(true);
  });

  it('BUG-03: menyembunyikan rata_rata_nilai (null) saat spp_lunas=false meski DISETUJUI, dan memfilter jenis_rapor SAS', async () => {
    let whereIntra: unknown;
    const { svc } = buat('SD', baseSiswaTx({
      raporCatatan: { findFirst: async () => ({ status_rapor: 'DISETUJUI' }) },
      raporIntrakurikuler: {
        findMany: async (args: { where: unknown }) => {
          whereIntra = args.where;
          return [{ nilai_akhir_angka: 88 }, { nilai_akhir_angka: 92 }];
        },
      },
      sisaSpp: '350000',
    }));
    const res = await svc.siswa({ sub: 'u-1', jenjang: ['SD'], roles: [{ role: 'SISWA', jenjang: 'SD' }] }, aktor);
    expect(whereIntra).toMatchObject({ jenis_rapor: 'SAS' });
    expect(res.data.rapor_semester_ini?.spp_lunas).toBe(false);
    expect(res.data.rapor_semester_ini?.rata_rata_nilai).toBeNull();
  });

  it('ORANG_TUA wajib mengirim id_siswa (400) dan ditolak 403 bila bukan anaknya', async () => {
    const ortuUser: AuthUser = { sub: 'u-ortu', jenjang: ['SD'], roles: [{ role: 'ORANG_TUA', jenjang: 'SD' }] };
    const { svc: svcMissing } = buat('SD', baseSiswaTx());
    await expect(svcMissing.siswa(ortuUser, aktor)).rejects.toBeInstanceOf(BadRequestException);

    const { svc: svcAsing } = buat('SD', baseSiswaTx({ siswaOrtu: { findFirst: async () => null } }));
    await expect(svcAsing.siswa(ortuUser, aktor, 's-asing')).rejects.toBeInstanceOf(ForbiddenException);

    const { svc: svcAnak } = buat('SD', baseSiswaTx({ siswaOrtu: { findFirst: async () => ({ id: 'so-1' }) } }));
    const resAnak = await svcAnak.siswa(ortuUser, aktor, 's-1');
    expect(resAnak.data.siswa.id).toBe('s-1');
  });

  it('ringkas mengirim tipe sesuai role user (JENJANG vs SISWA)', async () => {
    const { svc: svcAj } = buat('SD');
    const rAj = await svcAj.ringkas({ sub: 'u-aj', jenjang: ['SD'], roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }] }, aktor);
    expect(rAj.data.tipe).toBe('JENJANG');

    const { svc: svcSis } = buat('SD', baseSiswaTx());
    const rSis = await svcSis.ringkas({ sub: 'u-1', jenjang: ['SD'], roles: [{ role: 'SISWA', jenjang: 'SD' }] }, aktor);
    expect(rSis.data.tipe).toBe('SISWA');
  });
});
