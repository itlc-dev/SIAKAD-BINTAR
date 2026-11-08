import { ConflictException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateRuanganDto, ListRuanganQueryDto } from './ruangan.dto';
import { RuanganService } from './ruangan.service';

// Baris tabel palsu di test: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['STAF_TU'] };
const tgl = new Date('2026-11-04T00:00:00.000Z');

/** TenantPrisma palsu. `transaksi` mencatat aktor yang dipakai dan meneruskan `tx` yang berisi tabel palsu yang sama. */
function buat(o: { ada?: boolean; createError?: unknown } = {}) {
  const dipakai: unknown[] = [];
  const panggilan: Baris = {};
  const ruangan = {
    findMany: async (a: Baris) => {
      panggilan.findMany = a;
      return [{ id: 'r-1', kode_ruangan: 'A1', nama_ruangan: 'Kelas A1', jenis_ruangan: null, kapasitas: 30, lantai: '1', kondisi: null, created_at: tgl, updated_at: tgl }];
    },
    count: async (a: Baris) => {
      panggilan.count = a;
      return 41;
    },
    findFirst: async () => (o.ada ? { id: 'r-0' } : null),
    create: async (a: Baris) => {
      if (o.createError) throw o.createError;
      panggilan.create = a;
      return { id: 'r-2', created_at: tgl, updated_at: tgl, ...a.data };
    },
  };
  const tenant = {
    db: { ruangan },
    transaksi: async (a: unknown, fn: (tx: Baris) => Promise<unknown>) => {
      dipakai.push(a);
      return fn({ ruangan });
    },
  };
  return { svc: new RuanganService(tenant as never), dipakai, panggilan };
}

describe('RuanganService.list', () => {
  it('memberi paginasi, urut kode, dan mengubah tanggal ke ISO', async () => {
    const { svc, panggilan } = buat();
    const r = await svc.list({ page: 3, limit: 10 });
    expect(r.meta).toEqual({ page: 3, limit: 10, total: 41, total_pages: 5 });
    expect(panggilan.findMany).toMatchObject({ skip: 20, take: 10, orderBy: [{ kode_ruangan: 'asc' }] });
    expect(r.data[0]).toMatchObject({ kode_ruangan: 'A1', created_at: '2026-11-04T00:00:00.000Z' });
  });

  it('q mencari di kode dan nama tanpa beda huruf besar, jenis_ruangan menyaring', async () => {
    const { svc, panggilan } = buat();
    await svc.list({ q: 'lab', jenis_ruangan: 'LABORATORIUM' });
    expect(panggilan.count.where).toEqual({
      jenis_ruangan: { equals: 'LABORATORIUM', mode: 'insensitive' },
      OR: [{ kode_ruangan: { contains: 'lab', mode: 'insensitive' } }, { nama_ruangan: { contains: 'lab', mode: 'insensitive' } }],
    });
  });

  it('tanpa filter: where kosong, default halaman 1 dan 20 baris', async () => {
    const { svc, panggilan } = buat();
    const r = await svc.list({});
    expect(panggilan.count.where).toEqual({});
    expect(r.meta).toMatchObject({ page: 1, limit: 20 });
  });
});

describe('RuanganService.create', () => {
  const dto = { kode_ruangan: 'LAB-1', nama_ruangan: 'Lab Komputer 1', kapasitas: 36 };

  it('menulis lewat transaksi(aktor), kolom opsional menjadi null', async () => {
    const { svc, dipakai, panggilan } = buat();
    const r = await svc.create(dto as never, aktor);
    expect(dipakai).toEqual([aktor]);
    expect(panggilan.create.data).toEqual({
      kode_ruangan: 'LAB-1', nama_ruangan: 'Lab Komputer 1', jenis_ruangan: null, kapasitas: 36, lantai: null, kondisi: null,
    });
    expect(r.message).toBe('Ruangan dibuat');
    expect(r.data).toMatchObject({ id: 'r-2', kode_ruangan: 'LAB-1' });
  });

  it('kode sudah ada: 409 berbahasa Indonesia dan tidak menulis', async () => {
    const { svc, panggilan } = buat({ ada: true });
    const p = svc.create(dto as never, aktor);
    await expect(p).rejects.toBeInstanceOf(ConflictException);
    await expect(p).rejects.toThrow('Kode ruangan sudah dipakai');
    expect(panggilan.create).toBeUndefined();
  });

  it('balapan: unique index menolak (P2002) tetap dijawab 409', async () => {
    const { svc } = buat({ createError: { code: 'P2002' } });
    await expect(svc.create(dto as never, aktor)).rejects.toThrow('Kode ruangan sudah dipakai');
  });

  it('galat lain diteruskan apa adanya', async () => {
    const boom = new Error('koneksi putus');
    const { svc } = buat({ createError: boom });
    await expect(svc.create(dto as never, aktor)).rejects.toBe(boom);
  });
});

describe('DTO ruangan', () => {
  const cek = async (cls: new () => object, plain: object) =>
    (await validate(plainToInstance(cls, plain), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);

  it('menerima ruangan minimal dan memangkas spasi', async () => {
    const dto = plainToInstance(CreateRuanganDto, { kode_ruangan: '  A1 ', nama_ruangan: ' Kelas A1 ' });
    expect(await validate(dto)).toEqual([]);
    expect(dto.kode_ruangan).toBe('A1');
    expect(dto.nama_ruangan).toBe('Kelas A1');
  });

  it('menolak kode kosong, kode lebih dari 20 karakter, kapasitas 0, dan field asing', async () => {
    expect(await cek(CreateRuanganDto, { kode_ruangan: '   ', nama_ruangan: 'x' })).toContain('kode_ruangan');
    expect(await cek(CreateRuanganDto, { kode_ruangan: 'K'.repeat(21), nama_ruangan: 'x' })).toContain('kode_ruangan');
    expect(await cek(CreateRuanganDto, { kode_ruangan: 'A', nama_ruangan: 'x', kapasitas: 0 })).toContain('kapasitas');
    expect(await cek(CreateRuanganDto, { kode_ruangan: 'A', nama_ruangan: 'x', id: 'x' })).toContain('id');
  });

  it('query: limit maksimum 100 dan angka dari string', async () => {
    expect(await cek(ListRuanganQueryDto, { limit: '101' })).toContain('limit');
    const q = plainToInstance(ListRuanganQueryDto, { page: '2', limit: '50' });
    expect(await validate(q)).toEqual([]);
    expect(q).toMatchObject({ page: 2, limit: 50 });
  });
});
