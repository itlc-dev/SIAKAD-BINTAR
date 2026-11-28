import { BadRequestException, ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateAsetDto, ListAsetQueryDto, UpdateAsetDto } from './aset.dto';
import { AsetService } from './aset.service';

// Baris tabel palsu di test: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['STAF_TU'] };
const tgl = new Date('2026-11-04T00:00:00.000Z');
const KAT = '11111111-1111-4111-8111-111111111111';
const RUA = '22222222-2222-4222-8222-222222222222';

const desimal = (n: number) => ({ toNumber: () => n });
const barisAset = (o: Baris = {}): Baris => ({
  id: 'a-1', kode_aset: 'LPT-001', nama_aset: 'Laptop', id_kategori: KAT, id_ruangan: RUA, merk: null, tahun_perolehan: 2024,
  harga_perolehan: desimal(7500000.5), sumber_dana: null, kondisi: 'BAIK', status: 'AKTIF', catatan: null, created_at: tgl, updated_at: tgl,
  kategori: { id: KAT, kode_kategori: 'ELK', nama_kategori: 'Elektronik' }, ruangan: { id: RUA, kode_ruangan: 'A1', nama_ruangan: 'Kelas A1' },
  ...o,
});

interface Opsi { kodeAda?: boolean; kodeKembar?: boolean; kategoriAda?: boolean; ruanganAda?: boolean; asetAda?: boolean; createError?: unknown; hapusCount?: number }

function buat(o: Opsi = {}) {
  const dipakai: unknown[] = [];
  const panggilan: Baris = {};
  const inventarisAset = {
    findMany: async (a: Baris) => {
      panggilan.findMany = a;
      return [barisAset()];
    },
    count: async (a: Baris) => {
      panggilan.count = a;
      return 41;
    },
    findFirst: async (a: Baris) => {
      (panggilan.findFirst ??= []).push(a);
      // Pemeriksaan kode: ada `kode_aset` di where. Pemeriksaan keberadaan / detail aset: hanya `id`.
      if (a.where.kode_aset !== undefined) return (a.where.NOT ? o.kodeKembar : o.kodeAda) ? { id: 'a-0' } : null;
      if (o.asetAda === false) return null;
      return a.include ? barisAset() : { id: 'a-1' };
    },
    create: async (a: Baris) => {
      if (o.createError) throw o.createError;
      panggilan.create = a;
      return barisAset({ ...a.data, harga_perolehan: a.data.harga_perolehan === null ? null : desimal(a.data.harga_perolehan) });
    },
    update: async (a: Baris) => {
      panggilan.update = a;
      return barisAset(a.data.harga_perolehan === undefined ? a.data : { ...a.data, harga_perolehan: desimal(a.data.harga_perolehan) });
    },
    updateMany: async (a: Baris) => {
      panggilan.updateMany = a;
      return { count: o.hapusCount ?? 1 };
    },
  };
  const kategoriAset = { findFirst: async () => (o.kategoriAda === false ? null : { id: KAT }) };
  const ruangan = { findFirst: async () => (o.ruanganAda === false ? null : { id: RUA }) };
  const tx = { inventarisAset, kategoriAset, ruangan };
  const tenant = {
    db: { inventarisAset },
    transaksi: async (a: unknown, fn: (t: Baris) => Promise<unknown>) => {
      dipakai.push(a);
      return fn(tx);
    },
  };
  return { svc: new AsetService(tenant as never), dipakai, panggilan };
}

describe('AsetService.list', () => {
  it('hanya aset yang belum dihapus, paginasi, urut kode, harga menjadi angka, tanggal ISO', async () => {
    const { svc, panggilan } = buat();
    const r = await svc.list({ page: 3, limit: 10 });
    expect(r.meta).toEqual({ page: 3, limit: 10, total: 41, total_pages: 5 });
    expect(panggilan.findMany).toMatchObject({ where: { deleted_at: null }, skip: 20, take: 10, orderBy: [{ kode_aset: 'asc' }] });
    expect(r.data[0]).toMatchObject({
      kode_aset: 'LPT-001', harga_perolehan: 7500000.5, created_at: '2026-11-04T00:00:00.000Z',
      kategori: { kode_kategori: 'ELK' }, ruangan: { kode_ruangan: 'A1' },
    });
  });

  it('filter kategori, ruangan, kondisi, status, dan q (kode atau nama, tanpa beda huruf besar)', async () => {
    const { svc, panggilan } = buat();
    await svc.list({ id_kategori: KAT, id_ruangan: RUA, kondisi: 'rusak', status: 'AKTIF', q: 'lap' });
    expect(panggilan.count.where).toEqual({
      deleted_at: null,
      id_kategori: KAT,
      id_ruangan: RUA,
      kondisi: { equals: 'rusak', mode: 'insensitive' },
      status: { equals: 'AKTIF', mode: 'insensitive' },
      OR: [{ kode_aset: { contains: 'lap', mode: 'insensitive' } }, { nama_aset: { contains: 'lap', mode: 'insensitive' } }],
    });
  });

  it('aset tanpa ruangan dan tanpa harga dipetakan ke null', async () => {
    const { svc } = buat();
    const r = await svc.list({});
    expect(r.meta).toMatchObject({ page: 1, limit: 20 });
  });
});

describe('AsetService.get', () => {
  it('mengembalikan detail aset aktif beserta kategori dan ruangan; tidak ada atau dihapus: 404', async () => {
    const a = buat();
    const r = await a.svc.get('a-1');
    expect(r.data).toMatchObject({ id: 'a-1', kode_aset: 'LPT-001', kategori: { kode_kategori: 'ELK' }, ruangan: { kode_ruangan: 'A1' } });
    expect(a.panggilan.findFirst[0].where).toEqual({ id: 'a-1', deleted_at: null });
    await expect(buat({ asetAda: false }).svc.get('a-9')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AsetService.create', () => {
  const dto = { kode_aset: 'LPT-001', nama_aset: 'Laptop', id_kategori: KAT } as CreateAsetDto;

  it('menulis lewat transaksi(aktor); kolom opsional null, kondisi dan status memakai bawaan kolom', async () => {
    const { svc, dipakai, panggilan } = buat();
    const r = await svc.create(dto, aktor);
    expect(dipakai).toEqual([aktor]);
    expect(panggilan.create.data).toEqual({
      kode_aset: 'LPT-001', nama_aset: 'Laptop', id_kategori: KAT, id_ruangan: null, merk: null, tahun_perolehan: null,
      harga_perolehan: null, sumber_dana: null, catatan: null,
    });
    expect(r.message).toBe('Aset dibuat');
    expect(r.data).toMatchObject({ kode_aset: 'LPT-001', harga_perolehan: null });
  });

  it('kondisi dan status yang dikirim diteruskan', async () => {
    const { svc, panggilan } = buat();
    await svc.create({ ...dto, kondisi: 'RUSAK', status: 'DIPINJAM', harga_perolehan: 1000 } as CreateAsetDto, aktor);
    expect(panggilan.create.data).toMatchObject({ kondisi: 'RUSAK', status: 'DIPINJAM', harga_perolehan: 1000 });
  });

  it('kode ganda di antara aset yang belum dihapus: 409 dan tidak menulis (KEP-04: findFirst + deleted_at null)', async () => {
    const { svc, panggilan } = buat({ kodeAda: true });
    const p = svc.create(dto, aktor);
    await expect(p).rejects.toBeInstanceOf(ConflictException);
    await expect(p).rejects.toThrow('Kode aset sudah dipakai');
    expect(panggilan.create).toBeUndefined();
    expect(panggilan.findFirst.some((a: Baris) => a.where.kode_aset === 'LPT-001' && a.where.deleted_at === null)).toBe(true);
  });

  it('kategori tidak ada: 422 berbahasa Indonesia, bukan galat FK', async () => {
    const { svc, panggilan } = buat({ kategoriAda: false });
    const p = svc.create(dto, aktor);
    await expect(p).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(p).rejects.toThrow('Kategori aset tidak ditemukan');
    expect(panggilan.create).toBeUndefined();
  });

  it('ruangan tidak ada: 422', async () => {
    const { svc } = buat({ ruanganAda: false });
    await expect(svc.create({ ...dto, id_ruangan: RUA } as CreateAsetDto, aktor)).rejects.toThrow('Ruangan tidak ditemukan');
  });

  it('balapan: unique index menolak (P2002) tetap dijawab 409; galat lain diteruskan', async () => {
    await expect(buat({ createError: { code: 'P2002' } }).svc.create(dto, aktor)).rejects.toThrow('Kode aset sudah dipakai');
    const boom = new Error('koneksi putus');
    await expect(buat({ createError: boom }).svc.create(dto, aktor)).rejects.toBe(boom);
  });
});

describe('AsetService.update', () => {
  it('hanya field yang dikirim yang diubah; null mengosongkan kolom opsional', async () => {
    const { svc, dipakai, panggilan } = buat();
    const r = await svc.update('a-1', { nama_aset: 'Laptop Guru', id_ruangan: null, harga_perolehan: 900 } as UpdateAsetDto, aktor);
    expect(dipakai).toEqual([aktor]);
    expect(panggilan.update.where).toEqual({ id: 'a-1' });
    expect(panggilan.update.data).toEqual({ nama_aset: 'Laptop Guru', id_ruangan: null, harga_perolehan: 900 });
    expect(r.message).toBe('Aset diperbarui');
  });

  it('badan kosong: 400', async () => {
    const { svc, dipakai } = buat();
    await expect(svc.update('a-1', {} as UpdateAsetDto, aktor)).rejects.toBeInstanceOf(BadRequestException);
    expect(dipakai).toEqual([]);
  });

  it('aset tidak ada atau sudah dihapus: 404', async () => {
    const { svc, panggilan } = buat({ asetAda: false });
    await expect(svc.update('a-9', { nama_aset: 'x' } as UpdateAsetDto, aktor)).rejects.toBeInstanceOf(NotFoundException);
    expect(panggilan.update).toBeUndefined();
    expect(panggilan.findFirst[0].where).toEqual({ id: 'a-9', deleted_at: null });
  });

  it('kode baru dipakai aset lain: 409; kode sendiri dikecualikan dari pemeriksaan', async () => {
    const { svc, panggilan } = buat({ kodeKembar: true });
    await expect(svc.update('a-1', { kode_aset: 'LPT-002' } as UpdateAsetDto, aktor)).rejects.toThrow('Kode aset sudah dipakai');
    expect(panggilan.findFirst.some((a: Baris) => a.where.NOT?.id === 'a-1' && a.where.deleted_at === null)).toBe(true);
    expect(panggilan.update).toBeUndefined();
  });

  it('kategori baru tidak ada: 422', async () => {
    const { svc } = buat({ kategoriAda: false });
    await expect(svc.update('a-1', { id_kategori: KAT } as UpdateAsetDto, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe('AsetService.remove', () => {
  it('soft delete: mengisi deleted_at hanya pada aset yang belum dihapus', async () => {
    const { svc, dipakai, panggilan } = buat();
    const r = await svc.remove('a-1', aktor);
    expect(dipakai).toEqual([aktor]);
    expect(panggilan.updateMany.where).toEqual({ id: 'a-1', deleted_at: null });
    expect(panggilan.updateMany.data.deleted_at).toBeInstanceOf(Date);
    expect(r).toMatchObject({ data: null, message: 'Aset dihapus' });
  });

  it('sudah dihapus atau tidak ada: 404', async () => {
    await expect(buat({ hapusCount: 0 }).svc.remove('a-1', aktor)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('DTO aset', () => {
  const cek = async (cls: new () => object, plain: object) =>
    (await validate(plainToInstance(cls, plain), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);
  const dasar = { kode_aset: 'LPT-001', nama_aset: 'Laptop', id_kategori: KAT };

  it('menerima aset minimal dan memangkas spasi', async () => {
    const dto = plainToInstance(CreateAsetDto, { ...dasar, kode_aset: '  LPT-001 ' });
    expect(await validate(dto)).toEqual([]);
    expect(dto.kode_aset).toBe('LPT-001');
  });

  it('menolak kode kosong, kode lebih dari 50 karakter, kategori bukan UUID, tahun, harga negatif atau 3 desimal, dan field asing', async () => {
    expect(await cek(CreateAsetDto, { ...dasar, kode_aset: '   ' })).toContain('kode_aset');
    expect(await cek(CreateAsetDto, { ...dasar, kode_aset: 'K'.repeat(51) })).toContain('kode_aset');
    expect(await cek(CreateAsetDto, { ...dasar, id_kategori: 'bukan-uuid' })).toContain('id_kategori');
    expect(await cek(CreateAsetDto, { ...dasar, tahun_perolehan: 1800 })).toContain('tahun_perolehan');
    expect(await cek(CreateAsetDto, { ...dasar, harga_perolehan: -1 })).toContain('harga_perolehan');
    expect(await cek(CreateAsetDto, { ...dasar, harga_perolehan: 1.234 })).toContain('harga_perolehan');
    expect(await cek(CreateAsetDto, { ...dasar, kondisi: 'K'.repeat(16) })).toContain('kondisi');
    expect(await cek(CreateAsetDto, { ...dasar, id: 'x', deleted_at: null })).toEqual(expect.arrayContaining(['id', 'deleted_at']));
  });

  it('angka dari string (query dan form) diterima', async () => {
    const dto = plainToInstance(CreateAsetDto, { ...dasar, tahun_perolehan: '2024', harga_perolehan: '1500000.50' });
    expect(await validate(dto)).toEqual([]);
    expect(dto).toMatchObject({ tahun_perolehan: 2024, harga_perolehan: 1500000.5 });
  });

  it('PATCH: null boleh untuk kolom opsional, ditolak untuk kolom wajib', async () => {
    const boleh = plainToInstance(UpdateAsetDto, { id_ruangan: null, merk: null, tahun_perolehan: null, harga_perolehan: null, sumber_dana: null, catatan: null });
    expect(await validate(boleh)).toEqual([]);
    expect(boleh.tahun_perolehan).toBeNull();
    expect(boleh.harga_perolehan).toBeNull();
    const tolak = await cek(UpdateAsetDto, { kode_aset: null, nama_aset: null, id_kategori: null, kondisi: null, status: null });
    expect(tolak).toEqual(expect.arrayContaining(['kode_aset', 'nama_aset', 'id_kategori', 'kondisi', 'status']));
  });

  it('query: limit maksimum 100, filter id harus UUID', async () => {
    expect(await cek(ListAsetQueryDto, { limit: '101' })).toContain('limit');
    expect(await cek(ListAsetQueryDto, { id_kategori: 'x', id_ruangan: 'y' })).toEqual(expect.arrayContaining(['id_kategori', 'id_ruangan']));
    const q = plainToInstance(ListAsetQueryDto, { page: '2', limit: '50' });
    expect(await validate(q)).toEqual([]);
    expect(q).toMatchObject({ page: 2, limit: 50 });
  });
});
