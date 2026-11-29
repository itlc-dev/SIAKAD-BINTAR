import { BadRequestException, ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SimpanBobotNilaiDto } from './bobot-nilai.dto';
import { BobotNilaiService, periksaBobotTambahan } from './bobot-nilai.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-admin', roles: ['ADMIN_JENJANG'] };
const now = new Date('2026-11-29T10:00:00Z');

const contohRow = (o: Baris = {}) => ({
  id: 'b-1',
  id_mata_pelajaran: null,
  id_semester: null,
  tingkat: null,
  fase: null,
  program_keahlian: null,
  bobot_sumatif_lm: '50',
  bobot_sumatif_akhir: '50',
  kkm: '75',
  bobot_tambahan: { HARIAN: 2, PTS: 1, PAS: 1, PRAKTIK: 1, PRODUK: 1, PROYEK: 1, PORTOFOLIO: 1 },
  metode_nilai_akhir: 'RATA_LM_SAS',
  sumber_deskripsi: 'SUMATIF_TP',
  pembulatan: 0,
  updated_at: now,
  mata_pelajaran: null,
  semester: null,
  ...o,
});

function buatTenant(opsi: { jenjang?: Jenjang; tabel?: Baris; error?: unknown } = {}) {
  const calls: Baris[] = [];
  const tx: Baris = {
    konfigurasiBobotNilai: {
      findMany: async () => [],
      findUnique: async () => contohRow(),
      create: async (a: Baris) => {
        if (opsi.error) throw opsi.error;
        calls.push({ op: 'create', ...a });
        return contohRow({ id: 'b-baru', ...a.data });
      },
      update: async (a: Baris) => {
        if (opsi.error) throw opsi.error;
        calls.push({ op: 'update', ...a });
        return contohRow({ id: a.where.id, ...a.data });
      },
      delete: async (a: Baris) => {
        calls.push({ op: 'delete', ...a });
        return contohRow({ id: a.where.id });
      },
    },
    mataPelajaran: { findUnique: async () => ({ id: 'm-1' }) },
    semester: {
      findUnique: async () => ({ id: 'sem-1', tgl_mulai: new Date('2026-07-13') }),
      findFirst: async () => ({ id: 'sem-1', tgl_mulai: new Date('2026-07-13') }),
    },
    ...opsi.tabel,
  };
  return {
    calls,
    tenant: {
      jenjang: opsi.jenjang ?? ('SMA' as Jenjang),
      db: tx,
      transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx),
    },
  };
}

describe('periksaBobotTambahan', () => {
  it('tanpa input memakai bobot K13 bawaan', () => {
    expect(periksaBobotTambahan(undefined)).toEqual({
      HARIAN: 2, PTS: 1, PAS: 1, PRAKTIK: 1, PRODUK: 1, PROYEK: 1, PORTOFOLIO: 1,
    });
  });

  it('menormalkan huruf besar dan membulatkan 2 desimal', () => {
    expect(periksaBobotTambahan({ harian: 2.556, pts: 1, pas: 1 })).toEqual({
      HARIAN: 2.56, PTS: 1, PAS: 1,
    });
  });

  it('menolak jenis tidak dikenal (400), nilai negatif / >100 (400), dan total aspek <= 0 (422)', () => {
    expect(() => periksaBobotTambahan({ UTS: 1 })).toThrow(BadRequestException);
    expect(() => periksaBobotTambahan({ HARIAN: -1 })).toThrow(BadRequestException);
    expect(() => periksaBobotTambahan({ HARIAN: 101 })).toThrow(BadRequestException);
    expect(() => periksaBobotTambahan({ HARIAN: 0, PTS: 0, PAS: 0 })).toThrow(UnprocessableEntityException);
    expect(() => periksaBobotTambahan({ PRAKTIK: 0, PRODUK: 0, PROYEK: 0, PORTOFOLIO: 0 })).toThrow(UnprocessableEntityException);
  });
});

describe('BobotNilaiService', () => {
  const dtoDasar = (o: Partial<SimpanBobotNilaiDto> = {}): SimpanBobotNilaiDto => ({
    bobot_sumatif_lm: 50,
    bobot_sumatif_akhir: 50,
    kkm: 75,
    bobot_tambahan: { HARIAN: 2, PTS: 1, PAS: 1, PRAKTIK: 1, PRODUK: 1, PROYEK: 1, PORTOFOLIO: 1 },
    metode_nilai_akhir: 'RATA_LM_SAS',
    sumber_deskripsi: 'SUMATIF_TP',
    pembulatan: 0,
    ...o,
  });

  it('list mengurutkan konfigurasi default jenjang paling atas', async () => {
    const { tenant } = buatTenant({
      tabel: {
        konfigurasiBobotNilai: {
          findMany: async () => [
            contohRow({ id: 'b-mapel', id_mata_pelajaran: 'm-1', mata_pelajaran: { kode_mapel: 'MTK', nama_mapel: 'Matematika' }, kkm: '78' }),
            contohRow({ id: 'b-default' }),
          ],
        },
      },
    });
    const svc = new BobotNilaiService(tenant as never);
    const r = await svc.list();
    expect(r.data?.map((x) => x.id)).toEqual(['b-default', 'b-mapel']);
    expect(r.data?.[1]?.kkm).toBe(78);
    expect(r.data?.[1]?.nama_mapel).toBe('Matematika');
  });

  it('simpan menambah baris baru dan memperbarui baris lama', async () => {
    const { tenant, calls } = buatTenant({ jenjang: 'SMKTR' });
    const svc = new BobotNilaiService(tenant as never);
    const baru = await svc.simpan(dtoDasar({ tingkat: '11', program_keahlian: 'tkr', kkm: 76 }), aktor);
    expect(baru.data?.program_keahlian).toBe('TKR');
    expect(baru.data?.kkm).toBe(76);
    expect(calls[0]?.op).toBe('create');

    const ubah = await svc.simpan(dtoDasar({ id: 'b-1', kkm: 80 }), aktor);
    expect(ubah.data?.kkm).toBe(80);
    expect(calls[1]?.op).toBe('update');
  });

  it('simpan menolak jumlah bobot 0, tingkat tidak sesuai jenjang, program_keahlian di non-SMK, dan cakupan ganda (409)', async () => {
    const svcSma = new BobotNilaiService(buatTenant({ jenjang: 'SMA' }).tenant as never);
    await expect(svcSma.simpan(dtoDasar({ bobot_sumatif_lm: 0, bobot_sumatif_akhir: 0 }), aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svcSma.simpan(dtoDasar({ tingkat: '7' }), aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svcSma.simpan(dtoDasar({ program_keahlian: 'TKR' }), aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);

    const svcDup = new BobotNilaiService(buatTenant({ error: { code: 'P2002' } }).tenant as never);
    await expect(svcDup.simpan(dtoDasar(), aktor)).rejects.toBeInstanceOf(ConflictException);
  });

  it('simpan menolak id tidak ditemukan (404)', async () => {
    const { tenant } = buatTenant({
      tabel: { konfigurasiBobotNilai: { findUnique: async () => null } },
    });
    const svc = new BobotNilaiService(tenant as never);
    await expect(svc.simpan(dtoDasar({ id: 'b-x' }), aktor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('hapus menolak penghapusan default jenjang (409), menerima penghapusan konfigurasi khusus, dan 404 bila tidak ada', async () => {
    const svcDefault = new BobotNilaiService(buatTenant().tenant as never);
    await expect(svcDefault.hapus('b-1', aktor)).rejects.toBeInstanceOf(ConflictException);

    const { tenant: tKhusus, calls } = buatTenant({
      tabel: {
        konfigurasiBobotNilai: {
          findUnique: async () => contohRow({ id: 'b-2', tingkat: '11' }),
          delete: async (a: Baris) => { calls.push(a); return contohRow({ id: 'b-2' }); },
        },
      },
    });
    const r = await new BobotNilaiService(tKhusus as never).hapus('b-2', aktor);
    expect(r.data).toEqual({ id: 'b-2' });
    expect(calls).toHaveLength(1);

    const { tenant: tKosong } = buatTenant({
      tabel: { konfigurasiBobotNilai: { findUnique: async () => null } },
    });
    await expect(new BobotNilaiService(tKosong as never).hapus('b-x', aktor)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('SimpanBobotNilaiDto', () => {
  it('menolak KKM > 100 atau pembulatan > 2; menerima input sah', async () => {
    const valid = plainToInstance(SimpanBobotNilaiDto, {
      bobot_sumatif_lm: 50,
      bobot_sumatif_akhir: 50,
      kkm: 75,
      metode_nilai_akhir: 'RATA_LM_SAS',
      sumber_deskripsi: 'SUMATIF_TP',
      pembulatan: 2,
    });
    expect(await validate(valid)).toHaveLength(0);

    const invalid = plainToInstance(SimpanBobotNilaiDto, {
      bobot_sumatif_lm: 50,
      bobot_sumatif_akhir: 50,
      kkm: 120,
      metode_nilai_akhir: 'RATA_LM_SAS',
      sumber_deskripsi: 'SUMATIF_TP',
      pembulatan: 3,
    });
    expect(await validate(invalid)).not.toHaveLength(0);
  });
});
