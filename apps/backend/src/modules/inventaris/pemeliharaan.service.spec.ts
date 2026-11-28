import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreatePemeliharaanDto } from './pemeliharaan.dto';
import { PemeliharaanService } from './pemeliharaan.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['STAF_TU'] };
const tgl = new Date('2026-11-04T00:00:00.000Z');
const STF = '33333333-3333-4333-8333-333333333333';

function buat(o: { asetAda?: boolean; stafAda?: boolean } = {}) {
  const dipakai: unknown[] = [];
  const panggilan: Baris = {};
  const inventarisAset = { findFirst: async (a: Baris) => ((panggilan.cekAset ??= []).push(a), o.asetAda === false ? null : { id: 'a-1' }) };
  const pemeliharaanAset = {
    findMany: async (a: Baris) => {
      panggilan.findMany = a;
      return [{ id: 'p-1', id_aset: 'a-1', id_penanggung_jawab: STF, penanggung_jawab: { id: STF, nama_lengkap: 'Staf TU 1' }, tanggal: tgl, jenis_pemeliharaan: 'SERVIS', deskripsi: null, biaya: { toNumber: () => 150000 }, created_at: tgl }];
    },
    count: async (a: Baris) => {
      panggilan.count = a;
      return 5;
    },
    create: async (a: Baris) => {
      panggilan.create = a;
      // Prisma mengembalikan Decimal untuk kolom numeric.
      return {
        id: 'p-2', created_at: tgl, ...a.data,
        penanggung_jawab: a.data.id_penanggung_jawab ? { id: a.data.id_penanggung_jawab, nama_lengkap: 'Staf TU 1' } : null,
        biaya: a.data.biaya === null ? null : { toNumber: () => a.data.biaya },
      };
    },
  };
  const staf = { findFirst: async () => (o.stafAda === false ? null : { id: STF }) };
  const tenant = {
    db: { inventarisAset, pemeliharaanAset },
    transaksi: async (a: unknown, fn: (tx: Baris) => Promise<unknown>) => {
      dipakai.push(a);
      return fn({ inventarisAset, pemeliharaanAset, staf });
    },
  };
  return { svc: new PemeliharaanService(tenant as never), dipakai, panggilan };
}

describe('PemeliharaanService.list', () => {
  it('terbaru dulu, paginasi, tanggal YYYY-MM-DD, biaya angka', async () => {
    const { svc, panggilan } = buat();
    const r = await svc.list('a-1', { page: 2, limit: 2 });
    expect(r.meta).toEqual({ page: 2, limit: 2, total: 5, total_pages: 3 });
    expect(panggilan.findMany).toMatchObject({ where: { id_aset: 'a-1' }, skip: 2, take: 2, orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }] });
    expect(r.data[0]).toMatchObject({ tanggal: '2026-11-04', biaya: 150000, jenis_pemeliharaan: 'SERVIS', penanggung_jawab: { id: STF, nama_lengkap: 'Staf TU 1' } });
  });

  it('aset tidak ada atau sudah dihapus: 404', async () => {
    const { svc, panggilan } = buat({ asetAda: false });
    await expect(svc.list('a-9', {})).rejects.toBeInstanceOf(NotFoundException);
    expect(panggilan.cekAset[0].where).toEqual({ id: 'a-9', deleted_at: null });
    expect(panggilan.findMany).toBeUndefined();
  });
});

describe('PemeliharaanService.create', () => {
  const dto = { tanggal: '2026-11-04', jenis_pemeliharaan: 'SERVIS', biaya: 150000 } as CreatePemeliharaanDto;

  it('menulis lewat transaksi(aktor) dengan tanggal tengah malam UTC; kolom opsional null', async () => {
    const { svc, dipakai, panggilan } = buat();
    const r = await svc.create('a-1', dto, aktor);
    expect(dipakai).toEqual([aktor]);
    expect(panggilan.create.data).toEqual({
      id_aset: 'a-1', id_penanggung_jawab: null, tanggal: new Date('2026-11-04T00:00:00.000Z'), jenis_pemeliharaan: 'SERVIS', deskripsi: null, biaya: 150000,
    });
    expect(r.message).toBe('Pemeliharaan dicatat');
  });

  it('aset tidak ada: 404 dan tidak menulis', async () => {
    const { svc, panggilan } = buat({ asetAda: false });
    await expect(svc.create('a-9', dto, aktor)).rejects.toBeInstanceOf(NotFoundException);
    expect(panggilan.create).toBeUndefined();
  });

  it('penanggung jawab bukan staf jenjang ini: 422', async () => {
    const { svc, panggilan } = buat({ stafAda: false });
    const p = svc.create('a-1', { ...dto, id_penanggung_jawab: STF } as CreatePemeliharaanDto, aktor);
    await expect(p).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(panggilan.create).toBeUndefined();
  });

  it('tanggal yang tidak ada di kalender: 422 sebelum menyentuh database', async () => {
    const { svc, dipakai } = buat();
    await expect(svc.create('a-1', { ...dto, tanggal: '2026-02-30' } as CreatePemeliharaanDto, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(dipakai).toEqual([]);
  });
});

describe('DTO pemeliharaan', () => {
  const cek = async (plain: object) =>
    (await validate(plainToInstance(CreatePemeliharaanDto, plain), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);

  it('menerima isian minimal dan lengkap', async () => {
    expect(await cek({ tanggal: '2026-11-04', jenis_pemeliharaan: 'SERVIS' })).toEqual([]);
    expect(await cek({ tanggal: '2026-11-04', jenis_pemeliharaan: 'SERVIS', deskripsi: 'Ganti baterai', biaya: 150000.5, id_penanggung_jawab: STF })).toEqual([]);
  });

  it('menolak tanggal salah format atau tidak valid, jenis kosong atau lebih dari 30 karakter, biaya negatif, dan field asing', async () => {
    expect(await cek({ tanggal: '04-11-2026', jenis_pemeliharaan: 'x' })).toContain('tanggal');
    expect(await cek({ tanggal: '2026-02-30', jenis_pemeliharaan: 'x' })).toContain('tanggal');
    expect(await cek({ tanggal: '2026-11-04', jenis_pemeliharaan: '  ' })).toContain('jenis_pemeliharaan');
    expect(await cek({ tanggal: '2026-11-04', jenis_pemeliharaan: 'J'.repeat(31) })).toContain('jenis_pemeliharaan');
    expect(await cek({ tanggal: '2026-11-04', jenis_pemeliharaan: 'x', biaya: -5 })).toContain('biaya');
    expect(await cek({ tanggal: '2026-11-04', jenis_pemeliharaan: 'x', id_aset: 'a' })).toContain('id_aset');
  });
});
