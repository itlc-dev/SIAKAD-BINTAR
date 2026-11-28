import { BadRequestException, NotFoundException, StreamableFile } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Readable } from 'node:stream';
import { BerkasArsipQueryDto, CreateArsipDto, ListArsipQueryDto, UpdateArsipDto } from './arsip.dto';
import { ArsipService, validasiBidang } from './arsip.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['STAF_TU'] };
const tgl = new Date('2026-11-04T00:00:00.000Z');
const OBJEK = '44444444-4444-4444-8444-444444444444';
const barisArsip = (o: Baris = {}): Baris => ({
  id: 'r-1', judul: 'SK Kepala Sekolah', kategori: 'SK', nomor_dokumen: null, deskripsi: null, tahun: '2026',
  id_storage_object: OBJEK, id_uploader: 'u-1', created_at: tgl, updated_at: tgl, ...o,
});

interface Opsi { ada?: boolean; hapusCount?: number; uploadError?: unknown; attachError?: unknown; jenjangError?: boolean }

/** `bidang` = field multipart yang "dikirim sebelum file"; StorageService palsu memanggil `sebelumSimpan` seperti aslinya. */
function buat(o: Opsi = {}, bidang: Record<string, string> = { judul: 'SK Kepala Sekolah', kategori: 'SK', tahun: '2026' }) {
  const dipakai: unknown[] = [];
  const panggilan: Baris = { urutan: [] };
  const arsipDokumen = {
    findMany: async (a: Baris) => {
      panggilan.findMany = a;
      return [barisArsip()];
    },
    count: async (a: Baris) => {
      panggilan.count = a;
      return 41;
    },
    findFirst: async (a: Baris) => {
      panggilan.findFirst = a;
      return o.ada === false ? null : barisArsip();
    },
    create: async (a: Baris) => {
      panggilan.urutan.push('create');
      panggilan.create = a;
      return barisArsip(a.data);
    },
    update: async (a: Baris) => {
      panggilan.update = a;
      return barisArsip(a.data);
    },
    updateMany: async (a: Baris) => {
      panggilan.updateMany = a;
      return { count: o.hapusCount ?? 1 };
    },
  };
  const tx = { arsipDokumen };
  const tenant = {
    get jenjang() {
      if (o.jenjangError) throw new Error('Route ini belum memakai @JenjangScope()');
      return 'SMKTR';
    },
    db: { arsipDokumen },
    yayasan: {
      user: {
        findMany: async (a: Baris) => {
          panggilan.users = a;
          return [{ id: 'u-1', nama_lengkap: 'Staf TU 1 SMKTR' }];
        },
      },
      storageObject: {
        findMany: async (a: Baris) => {
          panggilan.storageObjects = a;
          return [{ id: OBJEK, original_filename: 'sk kepala sekolah.pdf', mime_type: 'application/pdf', size_bytes: 2048n }];
        },
      },
    },
    transaksi: async (a: unknown, fn: (t: Baris) => Promise<unknown>) => {
      dipakai.push(a);
      return fn(tx);
    },
  };
  const storage = {
    upload: async (_req: unknown, jenjang: string, modul: string, opsi?: { sebelumSimpan?: (b: Record<string, string>) => Promise<void> | void }) => {
      panggilan.upload = { jenjang, modul };
      await opsi?.sebelumSimpan?.(bidang);
      if (o.uploadError) throw o.uploadError;
      panggilan.urutan.push('upload');
      return { id: OBJEK };
    },
    attachStorage: async (t: unknown, id: string, modul: string, idRecord: string) => {
      if (o.attachError) throw o.attachError;
      panggilan.urutan.push('attach');
      panggilan.attach = { tx: t, id, modul, idRecord };
    },
    buka: async (id: string) => {
      panggilan.buka = id;
      return { stream: Readable.from(Buffer.from('%PDF')), mime: 'application/pdf', nama: 'sk kepala sekolah.pdf', ukuran: 4 };
    },
  };
  return { svc: new ArsipService(tenant as never, storage as never), dipakai, panggilan };
}

describe('ArsipService.list', () => {
  it('hanya arsip yang belum dihapus, terbaru dulu, paginasi, tanggal ISO', async () => {
    const { svc, panggilan } = buat();
    const r = await svc.list({ page: 3, limit: 10 });
    expect(r.meta).toEqual({ page: 3, limit: 10, total: 41, total_pages: 5 });
    expect(panggilan.findMany).toMatchObject({ where: { deleted_at: null }, skip: 20, take: 10, orderBy: [{ created_at: 'desc' }, { id: 'asc' }] });
    expect(r.data[0]).toMatchObject({
      judul: 'SK Kepala Sekolah', id_storage_object: OBJEK, created_at: '2026-11-04T00:00:00.000Z',
      nama_uploader: 'Staf TU 1 SMKTR', nama_berkas: 'sk kepala sekolah.pdf', mime_type: 'application/pdf', ukuran_berkas: 2048,
    });
  });

  it('filter kategori, tahun, dan q (judul atau nomor dokumen, tanpa beda huruf besar)', async () => {
    const { svc, panggilan } = buat();
    await svc.list({ kategori: 'sk', tahun: '2026', q: 'kepala' });
    expect(panggilan.count.where).toEqual({
      deleted_at: null,
      kategori: { equals: 'sk', mode: 'insensitive' },
      tahun: '2026',
      OR: [{ judul: { contains: 'kepala', mode: 'insensitive' } }, { nomor_dokumen: { contains: 'kepala', mode: 'insensitive' } }],
    });
  });

  it('pengurutan dinamis sort_by dan sort_order dengan tie-breaker id asc', async () => {
    const { svc, panggilan } = buat();
    await svc.list({ sort_by: 'judul' });
    expect(panggilan.findMany.orderBy).toEqual([{ judul: 'asc' }, { id: 'asc' }]);
    await svc.list({ sort_by: 'tahun' });
    expect(panggilan.findMany.orderBy).toEqual([{ tahun: 'desc' }, { id: 'asc' }]);
    await svc.list({ sort_by: 'kategori', sort_order: 'desc' });
    expect(panggilan.findMany.orderBy).toEqual([{ kategori: 'desc' }, { id: 'asc' }]);
  });
});

describe('ArsipService.get', () => {
  it('mengembalikan arsip yang belum dihapus beserta metadata; tidak ada atau sudah dihapus: 404', async () => {
    const a = buat();
    expect((await a.svc.get('r-1')).data).toMatchObject({ id: 'r-1', nama_uploader: 'Staf TU 1 SMKTR', mime_type: 'application/pdf' });
    expect(a.panggilan.findFirst.where).toEqual({ id: 'r-1', deleted_at: null });
    await expect(buat({ ada: false }).svc.get('r-9')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ArsipService.bukaBerkas', () => {
  it('mengalirkan berkas inline untuk pratinjau dan attachment bila unduh=true', async () => {
    const { svc, panggilan } = buat();
    const pratinjau = await svc.bukaBerkas('r-1');
    expect(pratinjau).toBeInstanceOf(StreamableFile);
    expect(panggilan.buka).toBe(OBJEK);
    expect(pratinjau.getHeaders()).toMatchObject({
      type: 'application/pdf',
      disposition: "inline; filename*=UTF-8''sk%20kepala%20sekolah.pdf",
      length: 4,
    });

    const unduh = await svc.bukaBerkas('r-1', true);
    expect(unduh.getHeaders()).toMatchObject({
      type: 'application/pdf',
      disposition: "attachment; filename*=UTF-8''sk%20kepala%20sekolah.pdf",
      length: 4,
    });
  });

  it('arsip tidak ada atau sudah dihapus: 404 tanpa memanggil storage.buka', async () => {
    const { svc, panggilan } = buat({ ada: false });
    await expect(svc.bukaBerkas('r-9')).rejects.toBeInstanceOf(NotFoundException);
    expect(panggilan.buka).toBeUndefined();
  });
});

describe('ArsipService.create', () => {
  const req = {} as never;

  it('unggah dulu, lalu satu transaksi menautkan berkas dan menulis arsip; uploader dari aktor, bukan payload', async () => {
    const { svc, dipakai, panggilan } = buat();
    const r = await svc.create(req, aktor);
    expect(panggilan.upload).toEqual({ jenjang: 'SMKTR', modul: 'arsip' });
    expect(panggilan.urutan).toEqual(['upload', 'attach', 'create']);
    expect(dipakai).toEqual([aktor]);
    expect(panggilan.create.data).toMatchObject({
      judul: 'SK Kepala Sekolah', kategori: 'SK', nomor_dokumen: null, deskripsi: null, tahun: '2026', id_storage_object: OBJEK, id_uploader: 'u-1',
    });
    // Objek ditautkan ke id arsip yang sama yang ditulis ke baris.
    expect(panggilan.attach).toMatchObject({ id: OBJEK, modul: 'arsip', idRecord: panggilan.create.data.id });
    expect(panggilan.create.data.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.message).toBe('Arsip dibuat');
  });

  it('field tidak valid: 400 dengan errors per field, sebelum berkas diunggah dan tanpa menulis', async () => {
    const { svc, panggilan, dipakai } = buat({}, { judul: '   ', kategori: 'SK' });
    const p = svc.create(req, aktor);
    await expect(p).rejects.toBeInstanceOf(BadRequestException);
    const galat = ((await p.catch((e: BadRequestException) => e)) as BadRequestException).getResponse() as { message: { field: string }[] };
    expect(galat.message.map((e) => e.field)).toContain('judul');
    expect(panggilan.urutan).toEqual([]);
    expect(dipakai).toEqual([]);
  });

  it('galat unggah diteruskan dan tidak menulis arsip', async () => {
    const boom = new Error('R2 mati');
    const { svc, panggilan, dipakai } = buat({ uploadError: boom });
    await expect(svc.create(req, aktor)).rejects.toBe(boom);
    expect(panggilan.create).toBeUndefined();
    expect(dipakai).toEqual([]);
  });

  it('berkas gagal ditautkan: transaksi dibatalkan, arsip tidak ditulis', async () => {
    const boom = new BadRequestException('Berkas tidak valid atau sudah dipakai');
    const { svc, panggilan } = buat({ attachError: boom });
    await expect(svc.create(req, aktor)).rejects.toBe(boom);
    expect(panggilan.create).toBeUndefined();
  });

  it('route tanpa @JenjangScope(): gagal sebelum mengunggah apa pun (fail-closed)', async () => {
    const { svc, panggilan } = buat({ jenjangError: true });
    await expect(svc.create(req, aktor)).rejects.toThrow('@JenjangScope()');
    expect(panggilan.upload).toBeUndefined();
  });
});

describe('validasiBidang', () => {
  it('menerima field minimal, memangkas spasi', async () => {
    expect(await validasiBidang({ judul: '  SK  ', kategori: 'SK' })).toMatchObject({ judul: 'SK', kategori: 'SK' });
  });

  it('menolak field asing (mis. id_uploader dari payload), tahun salah, dan field melebihi 1000 byte', async () => {
    const galat = async (b: Record<string, string>) =>
      ((await validasiBidang(b).catch((e: BadRequestException) => e)) as BadRequestException).getResponse() as { message: { field: string }[] };
    expect((await galat({ judul: 'x', kategori: 'k', id_uploader: 'u-9' })).message.map((e) => e.field)).toContain('id_uploader');
    expect((await galat({ judul: 'x', kategori: 'k', tahun: '26' })).message.map((e) => e.field)).toContain('tahun');
    // 300 karakter Unicode 4-byte = 1200 byte: lewat batas byte walau di bawah batas karakter.
    expect((await galat({ judul: 'x', kategori: 'k', deskripsi: '😀'.repeat(300) })).message[0]).toMatchObject({ field: 'deskripsi' });
    expect((await galat({ kategori: 'k' })).message.map((e) => e.field)).toContain('judul');
  });
});

describe('ArsipService.update', () => {
  it('hanya field yang dikirim yang diubah; null mengosongkan kolom opsional; id_storage_object tidak tersentuh', async () => {
    const { svc, dipakai, panggilan } = buat();
    const r = await svc.update('r-1', { judul: 'SK Baru', nomor_dokumen: null } as UpdateArsipDto, aktor);
    expect(dipakai).toEqual([aktor]);
    expect(panggilan.update).toEqual({ where: { id: 'r-1' }, data: { judul: 'SK Baru', nomor_dokumen: null } });
    expect(r.message).toBe('Arsip diperbarui');
  });

  it('badan kosong: 400; arsip tidak ada atau sudah dihapus: 404', async () => {
    const a = buat();
    await expect(a.svc.update('r-1', {} as UpdateArsipDto, aktor)).rejects.toBeInstanceOf(BadRequestException);
    expect(a.dipakai).toEqual([]);
    const b = buat({ ada: false });
    await expect(b.svc.update('r-9', { judul: 'x' } as UpdateArsipDto, aktor)).rejects.toBeInstanceOf(NotFoundException);
    expect(b.panggilan.update).toBeUndefined();
    expect(b.panggilan.findFirst.where).toEqual({ id: 'r-9', deleted_at: null });
  });
});

describe('ArsipService.remove', () => {
  it('soft delete: mengisi deleted_at hanya pada arsip yang belum dihapus', async () => {
    const { svc, dipakai, panggilan } = buat();
    const r = await svc.remove('r-1', aktor);
    expect(dipakai).toEqual([aktor]);
    expect(panggilan.updateMany.where).toEqual({ id: 'r-1', deleted_at: null });
    expect(panggilan.updateMany.data.deleted_at).toBeInstanceOf(Date);
    expect(r).toMatchObject({ data: null, message: 'Arsip dihapus' });
  });

  it('sudah dihapus atau tidak ada: 404', async () => {
    await expect(buat({ hapusCount: 0 }).svc.remove('r-1', aktor)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('DTO arsip', () => {
  const cek = async (cls: new () => object, plain: object) =>
    (await validate(plainToInstance(cls, plain), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);

  it('menolak judul kosong, tahun bukan 4 digit, dan field asing; query limit maksimum 100', async () => {
    expect(await cek(CreateArsipDto, { judul: ' ', kategori: 'SK' })).toContain('judul');
    expect(await cek(CreateArsipDto, { judul: 'x', kategori: 'SK', tahun: '20266' })).toContain('tahun');
    expect(await cek(CreateArsipDto, { judul: 'x', kategori: 'SK', deleted_at: null })).toContain('deleted_at');
    expect(await cek(ListArsipQueryDto, { limit: '101' })).toContain('limit');
    expect(await cek(ListArsipQueryDto, { tahun: 'abcd' })).toContain('tahun');
    expect(await cek(ListArsipQueryDto, { sort_by: 'deleted_at', sort_order: 'acak' })).toEqual(expect.arrayContaining(['sort_by', 'sort_order']));
    expect(await cek(ListArsipQueryDto, { sort_by: 'judul', sort_order: 'asc' })).toEqual([]);
    expect(await cek(BerkasArsipQueryDto, { unduh: 'true' })).toEqual([]);
    expect(await cek(BerkasArsipQueryDto, { unduh: 'bukan-bool' })).toContain('unduh');
  });

  it('PATCH: null boleh untuk kolom opsional, ditolak untuk judul dan kategori', async () => {
    expect(await cek(UpdateArsipDto, { nomor_dokumen: null, tahun: null, deskripsi: null })).toEqual([]);
    expect(await cek(UpdateArsipDto, { judul: null, kategori: null })).toEqual(expect.arrayContaining(['judul', 'kategori']));
  });
});
