import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { PenempatanUjianService } from './penempatan.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-aj', roles: ['ADMIN_JENJANG'] };
const user = (role: Role, jenjang: Jenjang = 'SD', sub = 'u-1') => ({ sub, jenjang: [jenjang], roles: [{ role, jenjang }] });

const ID_P = '11111111-1111-4111-8111-111111111111';
const ID_S = '22222222-2222-4222-8222-222222222222';
const ID_R = '33333333-3333-4333-8333-333333333333';
const ID_M = '44444444-4444-4444-8444-444444444444';

function buatTenant(jenjang: Jenjang = 'SD', overrides: Baris = {}) {
  const sql: string[] = [];
  const opsiTx: Baris[] = [];
  const tx: Baris = {
    $queryRaw: async (s: TemplateStringsArray) => {
      const q = s.join('?');
      sql.push(q);
      if (q.includes('sp_generate_penempatan')) return [{ n: 45 }];
      if (q.includes('count(DISTINCT id_ruang_ujian)')) return [{ ruang: 2 }];
      if (q.includes('sp_umumkan_penempatan')) {
        return [{ id: ID_P, jenis_ujian: 'PAS', tgl_mulai: new Date('2026-12-01'), tgl_selesai: new Date('2026-12-10'), status_penempatan: 'DIUMUMKAN' }];
      }
      if (q.includes('sp_pindah_peserta')) return [{ id: 'pu-1' }];
      if (q.includes('FROM peserta_ujian pu')) {
        return [{
          id: 'pu-1', id_periode_ujian: ID_P, id_siswa: 'sis-1', nis: '001', nisn: '123', nama_lengkap: 'Andi',
          id_rombel: 'rm-1', nama_rombel: '1-A', no_peserta: 'SD-2026-1-PAS-0001', id_ruang_ujian: ID_R,
          kode_ruangan: 'R01', nama_ruangan: 'Ruang 1', no_kursi: 5,
        }];
      }
      return [];
    },
    periodeUjian: {
      count: async () => 1,
      findUnique: async () => ({ id: ID_P, tgl_mulai: new Date('2026-12-01'), tgl_selesai: new Date('2026-12-10') }),
      findFirst: async () => ({ id: ID_P, jenis_ujian: 'PAS', tgl_mulai: new Date('2026-12-01'), tgl_selesai: new Date('2026-12-10'), status_penempatan: 'DIUMUMKAN' }),
    },
    sesiUjian: {
      count: async () => 0,
      findUnique: async () => ({ id: ID_S, id_periode_ujian: ID_P, no_sesi: 1, jam_mulai: new Date('1970-01-01T07:30:00Z'), jam_selesai: new Date('1970-01-01T09:30:00Z'), _count: { jadwal_ujian: 0, pengawas_ujian: 0 } }),
      create: async ({ data }: Baris) => ({ id: ID_S, ...data, _count: { jadwal_ujian: 0 } }),
      delete: async () => ({}),
    },
    ruangan: { findUnique: async () => ({ id: ID_R, kode_ruangan: 'R01', nama_ruangan: 'Ruang 1', lantai: '1', kapasitas: 30 }) },
    ruangUjian: {
      count: async () => 0,
      aggregate: async () => ({ _max: { urutan: 2 } }),
      create: async ({ data }: Baris) => ({
        id: 'ru-1', ...data, ruangan: { kode_ruangan: 'R01', nama_ruangan: 'Ruang 1', lantai: '1', kapasitas: 30 }, _count: { peserta_ujian: 0 },
      }),
      findUnique: async () => ({ id: 'ru-1', id_periode_ujian: ID_P, id_ruangan: ID_R, kapasitas_ujian: 20, urutan: 1, ruangan: { kapasitas: 30 }, _count: { peserta_ujian: 0, pengawas_ujian: 0 } }),
      delete: async () => ({}),
    },
    mataPelajaran: { count: async () => 1 },
    jadwalUjian: {
      create: async ({ data }: Baris) => ({
        id: 'ju-1', ...data,
        sesi_ujian: { no_sesi: 1, jam_mulai: new Date('1970-01-01T07:30:00Z'), jam_selesai: new Date('1970-01-01T09:30:00Z') },
        mata_pelajaran: { kode_mapel: 'MTK', nama_mapel: 'Matematika' },
      }),
    },
    guru: { findFirst: async () => ({ id: 'g-1' }) },
    pengawasUjian: { findMany: async () => [] },
    ...overrides,
  };
  return {
    svc: new PenempatanUjianService({
      jenjang,
      db: tx,
      transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>, opsi?: Baris) => {
        if (opsi) opsiTx.push(opsi);
        return fn(tx);
      },
    } as never),
    sql,
    opsiTx,
  };
}

describe('PenempatanUjianService (F4-07, BUG-065)', () => {
  it('buatSesi menolak jam_selesai <= jam_mulai (422) dan no_sesi duplikat (409)', async () => {
    const { svc } = buatTenant();
    await expect(svc.buatSesi({ id_periode_ujian: ID_P, no_sesi: 1, jam_mulai: '09:30', jam_selesai: '07:30' }, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    const { svc: dup } = buatTenant('SD', { sesiUjian: { count: async () => 1 } });
    await expect(dup.buatSesi({ id_periode_ujian: ID_P, no_sesi: 1, jam_mulai: '07:30', jam_selesai: '09:30' }, aktor))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('hapusSesi menolak bila masih dipakai jadwal ujian (409)', async () => {
    const { svc } = buatTenant('SD', { sesiUjian: { findUnique: async () => ({ id: ID_S, _count: { jadwal_ujian: 2, pengawas_ujian: 0 } }) } });
    await expect(svc.hapusSesi(ID_S, aktor)).rejects.toBeInstanceOf(ConflictException);
  });

  it('buatRuang menolak kapasitas_ujian melebihi kapasitas ruangan (422) dan mengisi urutan otomatis', async () => {
    const { svc } = buatTenant();
    await expect(svc.buatRuang({ id_periode_ujian: ID_P, id_ruangan: ID_R, kapasitas_ujian: 35 }, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    const r = await svc.buatRuang({ id_periode_ujian: ID_P, id_ruangan: ID_R, kapasitas_ujian: 20 }, aktor);
    expect(r.data.urutan).toBe(3);
  });

  it('buatJadwal memeriksa tanggal dalam periode, tingkat per jenjang, dan program_keahlian khusus SMK', async () => {
    const { svc: sd } = buatTenant('SD');
    await expect(sd.buatJadwal({ id_periode_ujian: ID_P, id_sesi_ujian: ID_S, tanggal: '2026-12-20', id_mata_pelajaran: ID_M, tingkat: '1' }, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(sd.buatJadwal({ id_periode_ujian: ID_P, id_sesi_ujian: ID_S, tanggal: '2026-12-02', id_mata_pelajaran: ID_M, tingkat: '10' }, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(sd.buatJadwal({ id_periode_ujian: ID_P, id_sesi_ujian: ID_S, tanggal: '2026-12-02', id_mata_pelajaran: ID_M, tingkat: '1', program_keahlian: 'TKR' }, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);

    const { svc: smk } = buatTenant('SMKTR');
    await expect(smk.buatJadwal({ id_periode_ujian: ID_P, id_sesi_ujian: ID_S, tanggal: '2026-12-02', id_mata_pelajaran: ID_M, tingkat: '10' }, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    const okSmk = await smk.buatJadwal({ id_periode_ujian: ID_P, id_sesi_ujian: ID_S, tanggal: '2026-12-02', id_mata_pelajaran: ID_M, tingkat: '10', program_keahlian: 'TKR' }, aktor);
    expect(okSmk.data).toMatchObject({ tingkat: '10', program_keahlian: 'TKR', nama_mapel: 'Matematika' });
  });

  it('generatePenempatan memakai Serializable dan mengembalikan { peserta, ruang }', async () => {
    const { svc, sql, opsiTx } = buatTenant();
    const r = await svc.generatePenempatan({ id_periode_ujian: ID_P, strategi: 'CAMPUR' }, aktor);
    expect(opsiTx[0]).toMatchObject({ isolationLevel: 'Serializable' });
    expect(sql[0]).toContain('sp_generate_penempatan');
    expect(r.data).toEqual({ peserta: 45, ruang: 2 });
  });

  it('umumkanPenempatan dan pindahPeserta memanggil prosedur SQL terkait', async () => {
    const { svc, sql } = buatTenant();
    const u = await svc.umumkanPenempatan({ id_periode_ujian: ID_P }, aktor);
    expect(u.data.status_penempatan).toBe('DIUMUMKAN');
    expect(sql.some((q) => q.includes('sp_umumkan_penempatan'))).toBe(true);

    const p = await svc.pindahPeserta({ id_periode_ujian: ID_P, id_siswa: 'sis-1', id_ruang_ujian: ID_R, no_kursi: 5 }, aktor);
    expect(p.data.no_kursi).toBe(5);
    expect(sql.some((q) => q.includes('sp_pindah_peserta'))).toBe(true);
  });

  it('daftarPengawas untuk GURU disaring ke guru.id_user sendiri; daftarHadirRuang 404 bila ruang tak ada', async () => {
    let wherePengawas: Baris = {};
    const { svc } = buatTenant('SD', {
      pengawasUjian: { findMany: async (a: Baris) => { wherePengawas = a.where; return []; } },
      ruangUjian: { findUnique: async () => null },
    });
    await svc.daftarPengawas({ id_periode_ujian: ID_P }, user('GURU', 'SD', 'u-guru'));
    expect(wherePengawas.id_guru).toBe('g-1');
    await expect(svc.daftarHadirRuang('ru-x')).rejects.toBeInstanceOf(NotFoundException);
  });
});
