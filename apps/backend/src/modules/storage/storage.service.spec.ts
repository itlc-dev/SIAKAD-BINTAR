import { BadRequestException, ConflictException, NotFoundException, PayloadTooLargeException, ServiceUnavailableException, UnsupportedMediaTypeException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import type { Request } from 'express';
import { bacaKonfigR2, BerkasHilangError, type BerkasStore } from './berkas-store';
import { deteksiMime, MAKS_BYTE, StorageService } from './storage.service';

// Basis data dan R2 ditiru. Unggahan multipart nyata diurai busboy, jadi alur stream, magic bytes, hash, dan batas ukuran diuji sungguhan.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');

/** Permintaan multipart sungguhan: FormData diserialisasi Node, bukan dirakit tangan. */
async function multipart(isi: Buffer | null, mime: string, nama = 'berkas.png'): Promise<Request> {
  const fd = new FormData();
  fd.append('catatan', 'abaikan');
  if (isi) fd.append('file', new Blob([new Uint8Array(isi)], { type: mime }), nama);
  const res = new Response(fd);
  const buf = Buffer.from(await res.arrayBuffer());
  return Object.assign(Readable.from([buf]), { headers: { 'content-type': res.headers.get('content-type')! } }) as unknown as Request;
}

function siapkan(o: { store?: BerkasStore | null; simpanGagal?: Error } = {}) {
  const sql: { teks: string; nilai: unknown[] }[] = [];
  const disimpan: { key: string; isi: Buffer; mime: string }[] = [];
  const dihapus: string[][] = [];
  const catat = async (s: TemplateStringsArray, ...nilai: unknown[]) => { sql.push({ teks: s.join('?').replace(/\s+/g, ' ').trim(), nilai }); return 1; };
  const prisma = { yayasan: { $executeRaw: catat, $queryRaw: async (s: TemplateStringsArray, ...n: unknown[]) => { await catat(s, ...n); return s.join('?').includes('fn_gc_kandidat') ? kandidat.splice(0) : []; } } };
  const kandidat: { id: string; r2_object_key: string }[] = [];
  const store: BerkasStore | null = o.store === undefined ? {
    bucket: 'bucket-uji',
    simpan: async (key, body, mime) => {
      const bagian: Buffer[] = [];
      for await (const c of body) bagian.push(c as Buffer);
      if (o.simpanGagal) throw o.simpanGagal;
      disimpan.push({ key, isi: Buffer.concat(bagian), mime });
    },
    hapus: async (keys) => { dihapus.push(keys); },
    baca: async () => { throw new Error('baca tidak dipakai di uji ini'); },
  } : o.store;
  return { svc: new StorageService(prisma as never, store), sql, disimpan, dihapus, kandidat, prisma };
}

describe('deteksiMime (magic bytes)', () => {
  it('mengenali PDF, JPEG, dan PNG dari byte pertamanya', () => {
    expect(deteksiMime(PDF)).toBe('application/pdf');
    expect(deteksiMime(JPEG)).toBe('image/jpeg');
    expect(deteksiMime(PNG)).toBe('image/png');
  });
  it('menolak yang lain, termasuk berkas kosong dan ekstensi yang dipalsukan', () => {
    expect(deteksiMime(Buffer.alloc(0))).toBeNull();
    expect(deteksiMime(Buffer.from('MZ\x90\x00 program.exe'))).toBeNull();
    expect(deteksiMime(Buffer.from('<?php echo 1; ?>'))).toBeNull();
    expect(deteksiMime(Buffer.from('%PD'))).toBeNull();
  });
});

describe('bacaKonfigR2', () => {
  it('null bila salah satu variabel kosong, lengkap bila terisi, endpoint opsional', () => {
    const penuh = { R2_ACCOUNT_ID: 'a', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', R2_BUCKET_NAME: 'b' };
    expect(bacaKonfigR2({})).toBeNull();
    expect(bacaKonfigR2({ ...penuh, R2_BUCKET_NAME: '  ' })).toBeNull();
    expect(bacaKonfigR2(penuh)).toEqual({ accountId: 'a', accessKeyId: 'k', secretAccessKey: 's', bucket: 'b', endpoint: undefined });
    expect(bacaKonfigR2({ ...penuh, R2_ENDPOINT: 'http://localhost:9100' })?.endpoint).toBe('http://localhost:9100');
  });
});

describe('StorageService.upload', () => {
  it('tanpa R2 terkonfigurasi: 503, tidak ada baris dibuat', () => {
    const { svc, sql } = siapkan({ store: null });
    expect(() => svc.upload({} as Request, 'SD', 'siswa')).toThrow(ServiceUnavailableException);
    expect(sql).toHaveLength(0);
  });

  it('nama modul yang bisa menyusup ke kunci objek ditolak', async () => {
    const { svc } = siapkan();
    expect(() => svc.upload({} as Request, 'SD', '../etc')).toThrow(/tidak valid/);
    expect(() => svc.upload({} as Request, 'SD', 'Siswa')).toThrow(/tidak valid/);
  });

  it('PNG sah: objek tersimpan utuh, baris PENDING lalu hash dan ukuran terisi, kunci jenjang/modul/tahun/id', async () => {
    const { svc, sql, disimpan } = siapkan();
    const { id } = await svc.upload(await multipart(PNG, 'image/png', 'C:\\foto\\budi.png'), 'SD', 'siswa');
    expect(disimpan).toHaveLength(1);
    expect(disimpan[0]!.isi.equals(PNG)).toBe(true);
    expect(disimpan[0]!.mime).toBe('image/png');
    expect(disimpan[0]!.key).toBe(`sd/siswa/${new Date().getUTCFullYear()}/${id}`);
    expect(sql[0]!.teks).toContain('INSERT INTO storage_objects');
    expect(sql[0]!.teks).toContain("'PENDING'");
    expect(sql[0]!.nilai).toEqual(expect.arrayContaining([id, 'SD', 'bucket-uji', 'image/png', 'siswa']));
    expect(sql[1]!.teks).toContain('UPDATE storage_objects SET sha256_hash');
    expect(sql[1]!.nilai).toEqual([createHash('sha256').update(PNG).digest('hex'), PNG.length, id]);
  });

  it('nama berkas dipangkas ke nama dasarnya (tanpa jalur)', async () => {
    const { svc, sql } = siapkan();
    await svc.upload(await multipart(PDF, 'application/pdf', '../../rahasia/laporan.pdf'), 'YAYASAN', 'surat');
    expect(sql[0]!.nilai).toContain('laporan.pdf');
    expect(sql[0]!.nilai).toContain('YAYASAN');
  });

  it('tipe di luar PDF, JPEG, PNG: 400 dan tidak ada baris atau objek', async () => {
    const { svc, sql, disimpan } = siapkan();
    await expect(svc.upload(await multipart(Buffer.from('hello'), 'text/plain', 'a.txt'), 'SD', 'siswa')).rejects.toThrow('Tipe file text/plain tidak diizinkan');
    expect(sql).toHaveLength(0);
    expect(disimpan).toHaveLength(0);
  });

  it('mimeDiizinkan mempersempit tipe: PDF ditolak untuk jalur gambar, PNG tetap lolos', async () => {
    const gambar = new Set(['image/jpeg', 'image/png']);
    const { svc, sql } = siapkan();
    await expect(svc.upload(await multipart(PDF, 'application/pdf', 'a.pdf'), 'YAYASAN', 'avatar', { mimeDiizinkan: gambar })).rejects.toThrow('Tipe file application/pdf tidak diizinkan');
    expect(sql).toHaveLength(0);
    await expect(svc.upload(await multipart(PNG, 'image/png', 'a.png'), 'YAYASAN', 'avatar', { mimeDiizinkan: gambar })).resolves.toHaveProperty('id');
  });

  it('klaim palsu: dikirim sebagai image/png tetapi isinya PDF atau program: 400, tidak ada baris atau objek', async () => {
    const { svc, sql, disimpan } = siapkan();
    await expect(svc.upload(await multipart(PDF, 'image/png'), 'SD', 'siswa')).rejects.toThrow('Isi berkas tidak cocok');
    await expect(svc.upload(await multipart(Buffer.from('MZ\x90\x00\x03'), 'application/pdf', 'x.pdf'), 'SD', 'siswa')).rejects.toBeInstanceOf(BadRequestException);
    expect(sql).toHaveLength(0);
    expect(disimpan).toHaveLength(0);
  });

  it('melebihi 10 MB: 413, baris ditandai ORPHANED, objek tidak utuh', async () => {
    const { svc, sql, disimpan } = siapkan();
    const besar = Buffer.concat([PDF, Buffer.alloc(MAKS_BYTE, 0x41)]);
    await expect(svc.upload(await multipart(besar, 'application/pdf', 'besar.pdf'), 'SD', 'siswa')).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(sql[0]!.teks).toContain('INSERT INTO storage_objects');
    expect(sql.at(-1)!.teks).toContain("status_berkas = 'ORPHANED'");
    expect(disimpan).toHaveLength(0);
  }, 30_000);

  it('tepat 10 MB masih diterima', async () => {
    const { svc, disimpan } = siapkan();
    const pas = Buffer.concat([PDF, Buffer.alloc(MAKS_BYTE - PDF.length, 0x41)]);
    expect(pas.length).toBe(MAKS_BYTE);
    await svc.upload(await multipart(pas, 'application/pdf', 'pas.pdf'), 'SD', 'siswa');
    expect(disimpan[0]!.isi.length).toBe(MAKS_BYTE);
  }, 30_000);

  it('R2 gagal: baris ORPHANED dan galat asli diteruskan', async () => {
    const boom = new Error('R2 putus');
    const { svc, sql } = siapkan({ simpanGagal: boom });
    await expect(svc.upload(await multipart(JPEG, 'image/jpeg', 'a.jpg'), 'SD', 'siswa')).rejects.toBe(boom);
    expect(sql.at(-1)!.teks).toContain("status_berkas = 'ORPHANED'");
    expect(sql.some((s) => s.teks.includes('SET sha256_hash'))).toBe(false);
  });

  it('tanpa bagian file: 400; bukan multipart: 415', async () => {
    const { svc } = siapkan();
    await expect(svc.upload(await multipart(null, ''), 'SD', 'siswa')).rejects.toThrow('File wajib dikirim');
    const bukan = Object.assign(Readable.from([Buffer.from('{}')]), { headers: { 'content-type': 'application/json' } }) as unknown as Request;
    await expect(svc.upload(bukan, 'SD', 'siswa')).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
  });
});

describe('StorageService.attachStorage', () => {
  const tx = (n: number) => ({ $executeRaw: async () => n }) as never;
  it('satu baris berubah: berhasil; selain itu 400 (tidak valid, sudah dipakai, atau hash belum terisi)', async () => {
    const { svc } = siapkan();
    await expect(svc.attachStorage(tx(1), 'id', 'siswa', 'rec')).resolves.toBeUndefined();
    await expect(svc.attachStorage(tx(0), 'id', 'siswa', 'rec')).rejects.toThrow('Berkas tidak valid atau sudah dipakai');
  });
});

describe('StorageService.garbageCollect', () => {
  it('menghapus baris dulu, lalu objek hanya untuk baris yang benar-benar terhapus', async () => {
    const { svc, kandidat, dihapus, prisma } = siapkan();
    kandidat.push({ id: 'a', r2_object_key: 'sd/siswa/2026/a' }, { id: 'b', r2_object_key: 'sd/siswa/2026/b' });
    let n = 0;
    prisma.yayasan.$executeRaw = async () => { if (++n === 2) throw new Error('masih dirujuk'); return 1; };
    expect(await svc.garbageCollect()).toBe(1);
    expect(dihapus).toEqual([['sd/siswa/2026/a']]);
  });

  it('tanpa R2 terkonfigurasi tidak menghapus apa pun', async () => {
    const { svc, sql } = siapkan({ store: null });
    expect(await svc.garbageCollect()).toBe(0);
    expect(sql).toHaveLength(0);
  });
});

/** Multipart dengan field bernama sebelum atau sesudah file (urutan field menentukan apa yang terlihat hook). */
async function multipartBidang(bidangSebelum: Record<string, string>, bidangSesudah: Record<string, string> = {}): Promise<Request> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(bidangSebelum)) fd.append(k, v);
  fd.append('file', new Blob([new Uint8Array(PNG)], { type: 'image/png' }), 'a.png');
  for (const [k, v] of Object.entries(bidangSesudah)) fd.append(k, v);
  const res = new Response(fd);
  const buf = Buffer.from(await res.arrayBuffer());
  return Object.assign(Readable.from([buf]), { headers: { 'content-type': res.headers.get('content-type')! } }) as unknown as Request;
}

describe('StorageService.upload: sebelumSimpan', () => {
  it('menerima field yang dikirim SEBELUM file, dan hanya itu', async () => {
    const { svc, disimpan } = siapkan();
    let terlihat: Record<string, string> = {};
    await svc.upload(await multipartBidang({ jenis_berkas: 'KK' }, { terlambat: 'x' }), 'SD', 'ppdb', {
      sebelumSimpan: (b) => { terlihat = { ...b }; },
    });
    expect(terlihat).toEqual({ jenis_berkas: 'KK' });
    expect(disimpan).toHaveLength(1);
  });

  it('hook melempar: galat diteruskan, tidak ada baris dan tidak ada objek', async () => {
    const { svc, sql, disimpan } = siapkan();
    await expect(svc.upload(await multipartBidang({ jenis_berkas: 'XX' }), 'SD', 'ppdb', {
      sebelumSimpan: () => { throw new BadRequestException('jenis tidak diminta'); },
    })).rejects.toThrow('jenis tidak diminta');
    expect(sql).toHaveLength(0);
    expect(disimpan).toHaveLength(0);
  });

  it('hook asinkron ditunggu sebelum apa pun disimpan', async () => {
    const { svc, sql } = siapkan();
    const urutan: string[] = [];
    await svc.upload(await multipartBidang({ jenis_berkas: 'KK' }), 'SD', 'ppdb', {
      sebelumSimpan: async () => { await new Promise((r) => setTimeout(r, 20)); urutan.push(`hook; sql=${sql.length}`); },
    });
    expect(urutan).toEqual(['hook; sql=0']);
  });
});

describe('StorageService.buka', () => {
  const baris = { r2_object_key: 'sd/absensi/2026/abc', mime_type: 'application/pdf', original_filename: 'surat.pdf', size_bytes: 12n };
  const buat = (rows: unknown[], baca: BerkasStore['baca']) => {
    const store: BerkasStore = { bucket: 'b', simpan: async () => undefined, hapus: async () => undefined, baca };
    const prisma = { yayasan: { $queryRaw: async () => rows } };
    return new StorageService(prisma as never, store);
  };

  it('hanya berkas ATTACHED (dipilih lewat kueri); mengembalikan aliran, mime, nama, dan ukuran sebagai number', async () => {
    const svc = buat([baris], async () => Readable.from(['isi']));
    const r = await svc.buka('11111111-1111-4111-8111-111111111111');
    expect(r).toMatchObject({ mime: 'application/pdf', nama: 'surat.pdf', ukuran: 12 });
    expect(r.stream).toBeInstanceOf(Readable);
  });

  it('tidak ada baris ATTACHED = 404; objek hilang di penyimpanan = 404 (bukan 500)', async () => {
    await expect(buat([], async () => Readable.from([])).buka('11111111-1111-4111-8111-111111111111')).rejects.toBeInstanceOf(NotFoundException);
    const hilang = buat([baris], async () => { throw new BerkasHilangError('sd/absensi/2026/abc'); });
    await expect(hilang.buka('11111111-1111-4111-8111-111111111111')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('penyimpanan belum dikonfigurasi = 503', async () => {
    const svc = new StorageService({ yayasan: { $queryRaw: async () => [] } } as never, null);
    await expect(svc.buka('11111111-1111-4111-8111-111111111111')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('galat lain dari penyimpanan diteruskan apa adanya', async () => {
    const svc = buat([baris], async () => { throw new Error('disk rusak'); });
    await expect(svc.buka('11111111-1111-4111-8111-111111111111')).rejects.toThrow('disk rusak');
  });
});

describe('StorageService.simpanPdfBertanda', () => {
  const ID = '11111111-1111-4111-8111-111111111111';
  const baris = { r2_object_key: 'smp/rapor/2026/abc', jenjang_unit: 'SMP', modul_asal: 'RAPOR', status_berkas: 'PENDING' };
  const buat = (rows: unknown[], o: { simpanGagal?: Error } = {}) => {
    const disimpan: { key: string; isi: Buffer; mime: string }[] = [];
    const store: BerkasStore = {
      bucket: 'b',
      simpan: async (key, body, mime) => {
        const bagian: Buffer[] = [];
        for await (const c of body) bagian.push(c as Buffer);
        if (o.simpanGagal) throw o.simpanGagal;
        disimpan.push({ key, isi: Buffer.concat(bagian), mime });
      },
      hapus: async () => undefined,
      baca: async () => Readable.from([]),
    };
    return { svc: new StorageService({ yayasan: { $queryRaw: async () => rows } } as never, store), disimpan };
  };

  it('menulis ke kunci yang ditetapkan database dan mengembalikan sha256 serta ukuran', async () => {
    const { svc, disimpan } = buat([baris]);
    const r = await svc.simpanPdfBertanda(ID, Readable.from([PDF.subarray(0, 20), PDF.subarray(20)]));
    expect(disimpan).toHaveLength(1);
    expect(disimpan[0]).toMatchObject({ key: 'smp/rapor/2026/abc', mime: 'application/pdf' });
    expect(disimpan[0]!.isi.equals(PDF)).toBe(true);
    expect(r).toEqual({ jenjang: 'SMP', modul: 'RAPOR', sha256: createHash('sha256').update(PDF).digest('hex'), ukuran: PDF.length });
  });

  it('objek tidak ada atau bukan PDF bertanda tangan: 404', async () => {
    await expect(buat([]).svc.simpanPdfBertanda(ID, Readable.from([PDF]))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sudah ATTACHED: 409, tidak ada yang ditulis', async () => {
    const { svc, disimpan } = buat([{ ...baris, status_berkas: 'ATTACHED' }]);
    await expect(svc.simpanPdfBertanda(ID, Readable.from([PDF]))).rejects.toBeInstanceOf(ConflictException);
    expect(disimpan).toHaveLength(0);
  });

  it('isi bukan PDF (PNG atau program): 400, tidak ada yang ditulis', async () => {
    const { svc, disimpan } = buat([baris]);
    await expect(svc.simpanPdfBertanda(ID, Readable.from([PNG]))).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.simpanPdfBertanda(ID, Readable.from([Buffer.from('MZ program')]))).rejects.toBeInstanceOf(BadRequestException);
    expect(disimpan).toHaveLength(0);
  });

  it('lebih dari 10 MB: 413', async () => {
    const { svc } = buat([baris]);
    const besar = Buffer.concat([Buffer.from('%PDF-1.4 '), Buffer.alloc(MAKS_BYTE)]);
    await expect(svc.simpanPdfBertanda(ID, Readable.from([besar]))).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  it('penyimpanan gagal: galat asli diteruskan; tanpa penyimpanan: 503', async () => {
    await expect(buat([baris], { simpanGagal: new Error('disk penuh') }).svc.simpanPdfBertanda(ID, Readable.from([PDF]))).rejects.toThrow('disk penuh');
    const tanpa = new StorageService({ yayasan: { $queryRaw: async () => [baris] } } as never, null);
    await expect(tanpa.simpanPdfBertanda(ID, Readable.from([PDF]))).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(() => tanpa.bucketAktif()).toThrow(ServiceUnavailableException);
  });
});
