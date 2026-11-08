import { BadRequestException, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { AuthUser } from '../../common/guards/access';
import { DetailImporQueryDto, UnggahImporQueryDto } from './import.dto';
import { ImportService, MAKS_BARIS, UKURAN_POTONG, normalisasiHeader } from './import.service';

// Baris tabel palsu di test: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['STAF_TU'] };
const user = (sub: string, roles: AuthUser['roles'] = [{ role: 'STAF_TU', jenjang: 'SD' }]): AuthUser => ({ sub, jenjang: ['SD'], roles });
const tgl = new Date('2026-11-04T00:00:00.000Z');
const HEADER = 'nisn,nis,nama_lengkap,jenis_kelamin,tanggal_lahir\n';

async function* aliran(...potongan: string[]) {
  for (const p of potongan) yield Buffer.from(p);
}

function buat(o: { batch?: Baris | null; gagalBuat?: boolean } = {}) {
  const log: Baris = { createMany: [] as Baris[], raw: [] as string[], batchUpdate: [] as Baris[], deleteMany: 0 };
  const batchBaris = (x: Baris = {}) => ({
    id: 'b-1', jenis: 'SISWA', nama_berkas: 'siswa.csv', status: 'DIVALIDASI', total_baris: 3, baris_gagal: 1,
    id_pengunggah: 'u-1', created_at: tgl, updated_at: tgl, ...x,
  });
  const tx = {
    importBatch: {
      create: async ({ data }: Baris) => { log.create = data; return batchBaris({ ...data, status: 'DIUNGGAH', total_baris: 0, baris_gagal: 0 }); },
      update: async (a: Baris) => { log.batchUpdate.push(a); return batchBaris(); },
    },
    importBaris: {
      createMany: async ({ data }: Baris) => { log.createMany.push(data); return { count: data.length }; },
      deleteMany: async () => { log.deleteMany++; return { count: 0 }; },
    },
    $queryRaw: async (strings: TemplateStringsArray) => { log.raw.push(strings.join('?')); return [{ hasil: { ditambah: 2, diperbarui: 1, dilewati: 1 } }]; },
  };
  const db = {
    importBatch: {
      findFirst: async () => (o.batch === undefined ? batchBaris() : o.batch),
      findFirstOrThrow: async () => batchBaris(),
    },
    importBaris: {
      findMany: async () => [{ no_baris: 3, data: { nisn: '12' }, galat: ['nisn: harus 10 digit angka'] }],
      count: async () => 41,
    },
  };
  const tenant = {
    jenjang: 'SD',
    db,
    transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => {
      if (o.gagalBuat) throw new Error('db mati');
      return fn(tx);
    },
  };
  return { svc: new ImportService(tenant as never), log };
}

describe('normalisasiHeader', () => {
  it('huruf kecil, spasi dan strip menjadi garis bawah', () => {
    expect(normalisasiHeader(' Nama Lengkap ')).toBe('nama_lengkap');
    expect(normalisasiHeader('Tanggal-Lahir')).toBe('tanggal_lahir');
    expect(normalisasiHeader('NISN')).toBe('nisn');
  });
});

describe('ImportService.unggah', () => {
  it('menulis staging dengan nomor baris berkas (header = 1), memanggil validasi, dan mencatat pengunggah', async () => {
    const { svc, log } = buat();
    const r = await svc.unggah(aliran(HEADER + '3100000001,2026001,Budi,L,2013-09-16\n3100000002,2026002,Sari,P,2013-01-01\n'), 'SISWA', 'angkatan.csv', user('u-1'), aktor);
    expect(log.create).toMatchObject({ jenis: 'SISWA', nama_berkas: 'angkatan.csv', id_pengunggah: 'u-1' });
    expect(log.createMany).toHaveLength(1);
    expect(log.createMany[0]).toEqual([
      { id_batch: 'b-1', no_baris: 2, data: { nisn: '3100000001', nis: '2026001', nama_lengkap: 'Budi', jenis_kelamin: 'L', tanggal_lahir: '2013-09-16' } },
      { id_batch: 'b-1', no_baris: 3, data: { nisn: '3100000002', nis: '2026002', nama_lengkap: 'Sari', jenis_kelamin: 'P', tanggal_lahir: '2013-01-01' } },
    ]);
    expect(log.raw.join()).toContain('sp_validasi_import');
    expect(r.data.batch).toMatchObject({ id: 'b-1', status: 'DIVALIDASI', baris_valid: 2 });
    expect(r.data.kolom_diabaikan).toEqual([]);
  });

  it('header berhuruf besar dan berspasi, pemisah titik koma, sel UTF-8 terpotong di batas aliran, kolom asing diabaikan', async () => {
    const { svc, log } = buat();
    const teks = 'NISN;Nama Lengkap;Jenis Kelamin;Tanggal Lahir;Catatan\n3100000001;Müller Ñandú;L;2013-09-16;abaikan\n';
    const buf = Buffer.from(teks);
    const potong = buf.indexOf(Buffer.from('ü')) + 1; // di tengah dua byte "ü"
    async function* terbelah() { yield buf.subarray(0, potong); yield buf.subarray(potong); }
    const r = await svc.unggah(terbelah(), 'SISWA', undefined, user('u-1'), aktor);
    expect(log.create.nama_berkas).toBe('tanpa-nama.csv');
    expect(log.createMany[0][0].data).toEqual({ nisn: '3100000001', nama_lengkap: 'Müller Ñandú', jenis_kelamin: 'L', tanggal_lahir: '2013-09-16' });
    expect(r.data.kolom_diabaikan).toEqual(['catatan']);
  });

  it('menulis per UKURAN_POTONG baris dalam beberapa transaksi', async () => {
    const { svc, log } = buat();
    const baris = Array.from({ length: UKURAN_POTONG * 2 + 5 }, (_, i) => `31${String(i).padStart(8, '0')},n${i},Nama,L,2013-01-01\n`).join('');
    await svc.unggah(aliran(HEADER, baris), 'SISWA', 'besar.csv', user('u-1'), aktor);
    expect(log.createMany.map((c: Baris[]) => c.length)).toEqual([UKURAN_POTONG, UKURAN_POTONG, 5]);
  });

  it.each([
    ['kolom wajib hilang', 'nisn,nama_lengkap\n1,Budi\n', /Kolom wajib tidak ada di header: jenis_kelamin, tanggal_lahir/],
    ['header ganda', 'nisn,nisn,nama_lengkap,jenis_kelamin,tanggal_lahir\n', /Header ganda: nisn/],
    ['kolom lebih banyak dari header', HEADER + '1,2,Budi,L,2013-01-01,sisa\n', /Baris 2: jumlah kolom \(6\) lebih banyak dari header \(5\)/],
    ['hanya header', HEADER, /hanya berisi header/],
    ['kosong', '', /Berkas kosong/],
  ])('berkas tidak layak (%s) -> 400, staging dibuang, batch ditandai GAGAL', async (_n, isi, pola) => {
    const { svc, log } = buat();
    const p = svc.unggah(aliran(isi), 'SISWA', 'x.csv', user('u-1'), aktor);
    await expect(p).rejects.toBeInstanceOf(BadRequestException);
    await expect(p).rejects.toThrow(pola);
    expect(log.deleteMany).toBeGreaterThanOrEqual(1);
    expect(log.batchUpdate.at(-1)).toMatchObject({ where: { id: 'b-1' }, data: { status: 'GAGAL' } });
    expect(log.raw.join()).not.toContain('sp_validasi_import');
  });

  it('lebih dari MAKS_BARIS -> 413', async () => {
    const { svc } = buat();
    const baris = 'x,x,x,L,2013-01-01\n'.repeat(MAKS_BARIS + 1);
    await expect(svc.unggah(aliran(HEADER, baris), 'SISWA', 'x.csv', user('u-1'), aktor)).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  it('galat database saat membuat batch diteruskan apa adanya (tidak ada batch untuk ditandai)', async () => {
    const { svc } = buat({ gagalBuat: true });
    await expect(svc.unggah(aliran(HEADER), 'SISWA', 'x.csv', user('u-1'), aktor)).rejects.toThrow('db mati');
  });
});

describe('ImportService.detail dan terapkan: kepemilikan batch', () => {
  it('TU hanya melihat batch miliknya (404 untuk milik orang lain), AJ dan SA melihat semua', async () => {
    const { svc } = buat({ batch: { id: 'b-1', jenis: 'SISWA', nama_berkas: 'x', status: 'DIVALIDASI', total_baris: 3, baris_gagal: 1, id_pengunggah: 'u-lain', created_at: tgl, updated_at: tgl } });
    await expect(svc.detail('b-1', 1, 20, user('u-1'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.detail('b-1', 1, 20, user('u-2', [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }]))).resolves.toBeTruthy();
    await expect(svc.detail('b-1', 1, 20, user('u-3', [{ role: 'SUPER_ADMIN', jenjang: null }]))).resolves.toBeTruthy();
    // AJ jenjang lain bukan AJ di sini.
    await expect(svc.detail('b-1', 1, 20, user('u-4', [{ role: 'ADMIN_JENJANG', jenjang: 'SMP' }]))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('batch tidak ada -> 404', async () => {
    const { svc } = buat({ batch: null });
    await expect(svc.detail('b-9', 1, 20, user('u-1'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.terapkan('b-9', user('u-1'), aktor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('detail: baris gagal dipaginasi, meta.total = jumlah baris gagal', async () => {
    const { svc } = buat();
    const r = await svc.detail('b-1', 2, 10, user('u-1'));
    expect(r.meta).toEqual({ page: 2, limit: 10, total: 41, total_pages: 5 });
    expect(r.data.baris_gagal).toEqual([{ no_baris: 3, data: { nisn: '12' }, galat: ['nisn: harus 10 digit angka'] }]);
    expect(r.data.batch.baris_valid).toBe(2);
  });

  it('terapkan memanggil sp_terapkan_import dan mengembalikan ringkasan', async () => {
    const { svc, log } = buat();
    const r = await svc.terapkan('b-1', user('u-1', [{ role: 'ADMIN_JENJANG', jenjang: 'SD' }]), aktor);
    expect(log.raw.join()).toContain('sp_terapkan_import');
    expect(r.data).toMatchObject({ ditambah: 2, diperbarui: 1, dilewati: 1 });
  });
});

describe('DTO import', () => {
  it('jenis wajib dan hanya SISWA; nama_berkas opsional', async () => {
    const cek = async (plain: object) => (await validate(plainToInstance(UnggahImporQueryDto, plain), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);
    expect(await cek({})).toContain('jenis');
    expect(await cek({ jenis: 'GURU' })).toContain('jenis');
    expect(await cek({ jenis: 'SISWA', nama_berkas: 'a.csv' })).toEqual([]);
    expect(await cek({ jenis: 'SISWA', lain: 'x' })).toContain('lain');
  });

  it('detail: limit maksimum 100', async () => {
    expect((await validate(plainToInstance(DetailImporQueryDto, { limit: '101' }))).map((e) => e.property)).toContain('limit');
    expect(await validate(plainToInstance(DetailImporQueryDto, { page: '2', limit: '50' }))).toEqual([]);
  });
});
