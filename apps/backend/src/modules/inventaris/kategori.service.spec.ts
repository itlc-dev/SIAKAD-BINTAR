import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateKategoriAsetDto } from './kategori.dto';
import { KategoriAsetService } from './kategori.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'] };
const tgl = new Date('2026-11-04T00:00:00.000Z');

function buat(o: { ada?: boolean; createError?: unknown } = {}) {
  const dipakai: unknown[] = [];
  const panggilan: Baris = {};
  const kategoriAset = {
    findMany: async (a: Baris) => {
      panggilan.findMany = a;
      return [{ id: 'k-1', kode_kategori: 'ELK', nama_kategori: 'Elektronik', created_at: tgl }];
    },
    count: async (a: Baris) => {
      panggilan.count = a;
      return 21;
    },
    findFirst: async () => (o.ada ? { id: 'k-0' } : null),
    create: async (a: Baris) => {
      if (o.createError) throw o.createError;
      panggilan.create = a;
      return { id: 'k-2', created_at: tgl, ...a.data };
    },
  };
  const tenant = {
    db: { kategoriAset },
    transaksi: async (a: unknown, fn: (tx: Baris) => Promise<unknown>) => {
      dipakai.push(a);
      return fn({ kategoriAset });
    },
  };
  return { svc: new KategoriAsetService(tenant as never), dipakai, panggilan };
}

describe('KategoriAsetService.list', () => {
  it('paginasi, urut kode, tanggal ISO', async () => {
    const { svc, panggilan } = buat();
    const r = await svc.list({ page: 2, limit: 10 });
    expect(r.meta).toEqual({ page: 2, limit: 10, total: 21, total_pages: 3 });
    expect(panggilan.findMany).toMatchObject({ skip: 10, take: 10, orderBy: [{ kode_kategori: 'asc' }] });
    expect(r.data[0]).toEqual({ id: 'k-1', kode_kategori: 'ELK', nama_kategori: 'Elektronik', created_at: '2026-11-04T00:00:00.000Z' });
  });

  it('q mencari di kode dan nama tanpa beda huruf besar; tanpa q where kosong', async () => {
    const a = buat();
    await a.svc.list({ q: 'elek' });
    expect(a.panggilan.count.where).toEqual({
      OR: [{ kode_kategori: { contains: 'elek', mode: 'insensitive' } }, { nama_kategori: { contains: 'elek', mode: 'insensitive' } }],
    });
    const b = buat();
    await b.svc.list({});
    expect(b.panggilan.count.where).toEqual({});
  });
});

describe('KategoriAsetService.create', () => {
  const dto = { kode_kategori: 'MBL', nama_kategori: 'Mebel' };

  it('menulis lewat transaksi(aktor)', async () => {
    const { svc, dipakai, panggilan } = buat();
    const r = await svc.create(dto, aktor);
    expect(dipakai).toEqual([aktor]);
    expect(panggilan.create.data).toEqual(dto);
    expect(r.message).toBe('Kategori aset dibuat');
  });

  it('kode ganda: 409; balapan P2002: 409; galat lain diteruskan', async () => {
    const a = buat({ ada: true });
    await expect(a.svc.create(dto, aktor)).rejects.toBeInstanceOf(ConflictException);
    expect(a.panggilan.create).toBeUndefined();
    await expect(buat({ createError: { code: 'P2002' } }).svc.create(dto, aktor)).rejects.toThrow('Kode kategori sudah dipakai');
    const boom = new Error('koneksi putus');
    await expect(buat({ createError: boom }).svc.create(dto, aktor)).rejects.toBe(boom);
  });
});

describe('DTO kategori aset', () => {
  it('memangkas spasi; menolak kode kosong, kode lebih dari 20 karakter, dan field asing', async () => {
    const dto = plainToInstance(CreateKategoriAsetDto, { kode_kategori: ' ELK ', nama_kategori: ' Elektronik ' });
    expect(await validate(dto)).toEqual([]);
    expect(dto.kode_kategori).toBe('ELK');
    const cek = async (plain: object) =>
      (await validate(plainToInstance(CreateKategoriAsetDto, plain), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);
    expect(await cek({ kode_kategori: '  ', nama_kategori: 'x' })).toContain('kode_kategori');
    expect(await cek({ kode_kategori: 'K'.repeat(21), nama_kategori: 'x' })).toContain('kode_kategori');
    expect(await cek({ kode_kategori: 'A', nama_kategori: 'x', id: 'x' })).toContain('id');
  });
});

describe('KategoriAsetService.ubah dan hapus (BUG-088)', () => {
  function siap(o: { ada?: boolean; kodeLain?: boolean; aset?: number } = {}) {
    const dicatat: Baris = {};
    const tx = {
      kategoriAset: {
        findUnique: async () => (o.ada === false ? null : { id: 'k-1' }),
        findFirst: async () => (o.kodeLain ? { id: 'k-9' } : null),
        update: async (a: Baris) => { dicatat.update = a; return { id: 'k-1', created_at: tgl, kode_kategori: 'ELK', nama_kategori: 'Elektronik', ...a.data }; },
        delete: async (a: Baris) => { dicatat.delete = a; },
      },
      inventarisAset: { count: async () => o.aset ?? 0 },
    };
    const tenant = { db: tx, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
    return { svc: new KategoriAsetService(tenant as never), dicatat };
  }

  it('ubah: kolom yang dikirim saja; tanpa perubahan 400; tidak ada 404; kode ganda 409', async () => {
    const { svc, dicatat } = siap();
    await svc.ubah('k-1', { nama_kategori: 'Alat Elektronik' }, aktor);
    expect(dicatat.update).toEqual({ where: { id: 'k-1' }, data: { nama_kategori: 'Alat Elektronik' } });
    await expect(siap().svc.ubah('k-1', {}, aktor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(siap({ ada: false }).svc.ubah('k-x', { nama_kategori: 'X' }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(siap({ kodeLain: true }).svc.ubah('k-1', { kode_kategori: 'MBL' }, aktor)).rejects.toThrow('Kode kategori sudah dipakai');
  });

  it('hapus: kategori kosong dihapus; yang masih dipakai aset 409', async () => {
    const { svc, dicatat } = siap();
    await svc.hapus('k-1', aktor);
    expect(dicatat.delete).toEqual({ where: { id: 'k-1' } });
    const dipakai = siap({ aset: 3 });
    await expect(dipakai.svc.hapus('k-1', aktor)).rejects.toThrow('Kategori masih dipakai 3 aset');
    expect(dipakai.dicatat.delete).toBeUndefined();
  });
});
