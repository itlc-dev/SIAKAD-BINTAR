import { ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import { LingkupTpService } from './lingkup-tp.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const MAPEL = '11111111-1111-4111-8111-111111111111';
const LM = '22222222-2222-4222-8222-222222222222';
const aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'] };
const admin = { sub: 'u-admin', jenjang: ['SD'] as Jenjang[], roles: [{ role: 'ADMIN_JENJANG' as const, jenjang: 'SD' as Jenjang }] };
const guru = { sub: 'u-guru', jenjang: ['SD'] as Jenjang[], roles: [{ role: 'GURU' as const, jenjang: 'SD' as Jenjang }] };
const tgl = new Date('2026-11-23T00:00:00.000Z');

function layanan(tabel: Baris, jenjang: Jenjang = 'SD') {
  const tx = {
    mataPelajaran: { findUnique: async () => ({ id: MAPEL, tingkat: null }) },
    guru: { findFirst: async () => ({ id: 'g-1' }) },
    pengampuMapel: { count: async () => 1 },
    ...tabel,
  };
  const tenant = { jenjang, db: tx, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
  return new LingkupTpService(tenant as never);
}

const barisLm = (o: Baris = {}) => ({ id: LM, id_mata_pelajaran: MAPEL, kode_lm: 'LM1', nama_lingkup_materi: 'Bilangan', urutan: 1, tingkat: null, created_at: tgl, updated_at: tgl, ...o });
const barisTp = (o: Baris = {}) => ({
  id: 'tp-1', id_mata_pelajaran: MAPEL, id_lingkup_materi: LM, id_guru_pembuat: null, id_rombel: null, kode_tp: 'TP1.1', deskripsi_tp: 'memahami bilangan', urutan: 1,
  tingkat: null, fase: null, created_at: tgl, updated_at: tgl, lingkup_materi: { kode_lm: 'LM1' }, ...o,
});

describe('LingkupTpService: hak mengelola (kontrak: WK, GM)', () => {
  const dto = { id_mata_pelajaran: MAPEL, kode_lm: 'LM1', nama_lingkup_materi: 'Bilangan' };
  const lm = (guruAmpu: number) => ({
    guru: { findFirst: async () => ({ id: 'g-1' }) },
    pengampuMapel: { count: async () => guruAmpu },
    lingkupMateri: { findFirst: async () => null, aggregate: async () => ({ _max: { urutan: null } }), create: async (a: Baris) => barisLm(a.data) },
  });

  it('admin jenjang mengelola mapel mana pun tanpa diperiksa pengampu', async () => {
    const t = { ...lm(0), pengampuMapel: { count: async () => { throw new Error('tidak boleh dipanggil'); } } };
    await expect(layanan(t).buatLm(dto, admin, aktor)).resolves.toBeDefined();
  });

  it('guru mapel boleh untuk mapel yang diampunya, 403 untuk mapel lain', async () => {
    await expect(layanan(lm(1)).buatLm(dto, guru, aktor)).resolves.toBeDefined();
    await expect(layanan(lm(0)).buatLm(dto, guru, aktor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(layanan(lm(0)).buatLm(dto, guru, aktor)).rejects.toThrow('Anda bukan pengampu mapel ini');
  });

  it('akun guru tanpa baris guru aktif ditolak 403', async () => {
    const t = { ...lm(1), guru: { findFirst: async () => null } };
    await expect(layanan(t).buatLm(dto, guru, aktor)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('LingkupTpService.buatLm (BUG-105)', () => {
  const dto = { id_mata_pelajaran: MAPEL, kode_lm: 'LM1', nama_lingkup_materi: 'Bilangan' };
  const tabel = (o: { mapel?: unknown; dobel?: boolean; maks?: number | null } = {}) => {
    const dicatat: Baris = {};
    return {
      dicatat,
      t: {
        mataPelajaran: { findUnique: async () => (o.mapel === undefined ? { id: MAPEL, tingkat: null } : o.mapel) },
        lingkupMateri: {
          findFirst: async (a: Baris) => { dicatat.cariKode = a.where; return o.dobel ? { id: 'x' } : null; },
          aggregate: async () => ({ _max: { urutan: o.maks === undefined ? null : o.maks } }),
          create: async (a: Baris) => { dicatat.data = a.data; return barisLm(a.data); },
        },
      },
    };
  };

  it('mapel tidak ada = 404', async () => {
    await expect(layanan(tabel({ mapel: null }).t).buatLm(dto, admin, aktor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('tingkat di luar jenjang = 422; tingkat berbeda dari tingkat mapel = 422', async () => {
    await expect(layanan(tabel().t).buatLm({ ...dto, tingkat: '10' }, admin, aktor)).rejects.toThrow(/tidak berlaku untuk SD/);
    await expect(layanan(tabel({ mapel: { id: MAPEL, tingkat: '6' } }).t).buatLm({ ...dto, tingkat: '5' }, admin, aktor)).rejects.toThrow(/Mapel ini untuk tingkat 6/);
  });

  it('tingkat diwarisi dari mapel bila tidak diisi; urutan default = terakhir + 1', async () => {
    const x = tabel({ mapel: { id: MAPEL, tingkat: '6' }, maks: 4 });
    await layanan(x.t).buatLm(dto, admin, aktor);
    expect(x.dicatat.data).toMatchObject({ tingkat: '6', urutan: 5, kode_lm: 'LM1' });
    const y = tabel();
    await layanan(y.t).buatLm(dto, admin, aktor);
    expect(y.dicatat.data).toMatchObject({ tingkat: null, urutan: 1 });
  });

  it('kode LM yang sama untuk mapel dan tingkat yang sama = 409, dicari menurut mapel, tingkat, dan kode', async () => {
    const x = tabel({ dobel: true });
    await expect(layanan(x.t).buatLm({ ...dto, tingkat: '3' }, admin, aktor)).rejects.toBeInstanceOf(ConflictException);
    expect(x.dicatat.cariKode).toEqual({ id_mata_pelajaran: MAPEL, tingkat: '3', kode_lm: 'LM1' });
  });
});

describe('LingkupTpService.ubahLm dan hapusLm', () => {
  it('ubah: tidak ada = 404; kode bentrok = 409; kode sama tidak diperiksa', async () => {
    await expect(layanan({ lingkupMateri: { findUnique: async () => null } }).ubahLm(LM, {}, admin, aktor)).rejects.toBeInstanceOf(NotFoundException);
    const bentrok = { lingkupMateri: { findUnique: async () => barisLm(), findFirst: async () => ({ id: 'lain' }) } };
    await expect(layanan(bentrok).ubahLm(LM, { kode_lm: 'LM9' }, admin, aktor)).rejects.toBeInstanceOf(ConflictException);
    const sama = { lingkupMateri: { findUnique: async () => barisLm(), findFirst: async () => { throw new Error('tidak boleh'); }, update: async (a: Baris) => barisLm(a.data) }, tujuanPembelajaran: { count: async () => 2 } };
    const r = await layanan(sama).ubahLm(LM, { kode_lm: 'LM1', nama_lingkup_materi: 'Baru' }, admin, aktor);
    expect(r.data).toMatchObject({ jumlah_tp: 2 });
  });

  it('hapus: masih punya TP atau nilai sumatif = 409 dengan jumlahnya, tanpa menghapus', async () => {
    let dihapus = false;
    const t = (tp: number, nilai: number) => ({
      lingkupMateri: { findUnique: async () => ({ id_mata_pelajaran: MAPEL }), delete: async () => { dihapus = true; } },
      tujuanPembelajaran: { count: async () => tp }, penilaianSumatif: { count: async () => nilai },
    });
    await expect(layanan(t(3, 12)).hapusLm(LM, admin, aktor)).rejects.toThrow('masih punya 3 TP dan 12 nilai sumatif');
    expect(dihapus).toBe(false);
    await layanan(t(0, 0)).hapusLm(LM, admin, aktor);
    expect(dihapus).toBe(true);
  });
});

describe('LingkupTpService.buatTp (BUG-105)', () => {
  const dto = { id_mata_pelajaran: MAPEL, id_lingkup_materi: LM, kode_tp: 'TP1.1', deskripsi_tp: 'memahami bilangan' };
  function tabel(o: { lm?: unknown; rombel?: unknown; dobel?: boolean } = {}) {
    const dicatat: Baris = {};
    return {
      dicatat,
      t: {
        lingkupMateri: { findUnique: async () => (o.lm === undefined ? { id_mata_pelajaran: MAPEL, tingkat: null } : o.lm) },
        rombel: { findUnique: async () => (o.rombel === undefined ? { kelas: { tingkat: '6' } } : o.rombel), findMany: async () => [{ id: 'r-1', nama_rombel: '6-A' }] },
        tujuanPembelajaran: {
          findFirst: async (a: Baris) => { dicatat.cariKode = a.where; return o.dobel ? { id: 'x' } : null; },
          aggregate: async () => ({ _max: { urutan: 2 } }),
          create: async (a: Baris) => { dicatat.data = a.data; return barisTp(a.data); },
        },
        penilaianFormatif: { groupBy: async () => [] }, penilaianSumatif: { groupBy: async () => [] },
      },
    };
  }

  it('LM tidak ada = 422, LM milik mapel lain = 422', async () => {
    await expect(layanan(tabel({ lm: null }).t).buatTp(dto, admin, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(layanan(tabel({ lm: { id_mata_pelajaran: 'mapel-lain', tingkat: null } }).t).buatTp(dto, admin, aktor)).rejects.toThrow(/bukan milik mapel ini/);
  });

  it('tingkat dan fase diwarisi dari LM, bukan dari klien (LM tingkat 6 = fase C); LM tanpa tingkat = TP tanpa tingkat', async () => {
    const x = tabel({ lm: { id_mata_pelajaran: MAPEL, tingkat: '6' } });
    await layanan(x.t).buatTp(dto, admin, aktor);
    expect(x.dicatat.data).toMatchObject({ tingkat: '6', fase: 'C', urutan: 3, id_rombel: null, id_guru_pembuat: 'g-1' });
    const y = tabel();
    await layanan(y.t).buatTp(dto, admin, aktor);
    expect(y.dicatat.data).toMatchObject({ tingkat: null, fase: null });
  });

  it('TP khusus rombel: rombel harus ada dan bertingkat sama dengan LM', async () => {
    await expect(layanan(tabel({ rombel: null }).t).buatTp({ ...dto, id_rombel: 'r-1' }, admin, aktor)).rejects.toThrow('Rombel tidak ditemukan');
    const salah = tabel({ lm: { id_mata_pelajaran: MAPEL, tingkat: '5' }, rombel: { kelas: { tingkat: '6' } } });
    await expect(layanan(salah.t).buatTp({ ...dto, id_rombel: 'r-1' }, admin, aktor)).rejects.toThrow(/tingkat 5, sedangkan rombel itu tingkat 6/);
    const benar = tabel({ lm: { id_mata_pelajaran: MAPEL, tingkat: '6' }, rombel: { kelas: { tingkat: '6' } } });
    await layanan(benar.t).buatTp({ ...dto, id_rombel: 'r-1' }, admin, aktor);
    expect(benar.dicatat.data).toMatchObject({ id_rombel: 'r-1' });
  });

  it('kode TP yang sama untuk mapel, tingkat, dan rombel yang sama = 409', async () => {
    const x = tabel({ dobel: true, lm: { id_mata_pelajaran: MAPEL, tingkat: '6' } });
    await expect(layanan(x.t).buatTp(dto, admin, aktor)).rejects.toBeInstanceOf(ConflictException);
    expect(x.dicatat.cariKode).toEqual({ id_mata_pelajaran: MAPEL, tingkat: '6', kode_tp: 'TP1.1', id_rombel: null });
  });
});

describe('LingkupTpService.hapusTp dan listTp', () => {
  it('TP yang sudah dipakai nilai ditolak 409 dengan jumlahnya', async () => {
    let dihapus = false;
    const t = (f: number, s: number) => ({
      tujuanPembelajaran: { findUnique: async () => ({ id_mata_pelajaran: MAPEL }), delete: async () => { dihapus = true; } },
      penilaianFormatif: { count: async () => f }, penilaianSumatif: { count: async () => s },
    });
    await expect(layanan(t(5, 20)).hapusTp('tp-1', admin, aktor)).rejects.toThrow('TP sudah dipakai 5 nilai formatif dan 20 nilai sumatif');
    expect(dihapus).toBe(false);
    await layanan(t(0, 0)).hapusTp('tp-1', admin, aktor);
    expect(dihapus).toBe(true);
  });

  it('daftar TP menyertakan kode LM, nama rombel, dan jumlah nilai (formatif + sumatif) untuk peringatan ubah dan hapus', async () => {
    const rows = [barisTp({ id: 'tp-1', id_rombel: 'r-1' }), barisTp({ id: 'tp-2' })];
    const db = {
      tujuanPembelajaran: { findMany: async () => rows, count: async () => 2 },
      penilaianFormatif: { groupBy: async () => [{ id_tujuan_pembelajaran: 'tp-1', _count: { _all: 10 } }] },
      penilaianSumatif: { groupBy: async () => [{ id_tujuan_pembelajaran: 'tp-1', _count: { _all: 4 } }] },
      rombel: { findMany: async () => [{ id: 'r-1', nama_rombel: '6-A' }] },
    };
    const r = await layanan(db).listTp({ id_mata_pelajaran: MAPEL });
    expect(r.data[0]).toMatchObject({ id: 'tp-1', kode_lm: 'LM1', nama_rombel: '6-A', jumlah_nilai: 14 });
    expect(r.data[1]).toMatchObject({ id: 'tp-2', nama_rombel: null, jumlah_nilai: 0 });
    expect(r.meta).toMatchObject({ total: 2 });
  });
});
