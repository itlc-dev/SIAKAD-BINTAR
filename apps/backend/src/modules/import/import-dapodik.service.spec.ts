import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { buatXlsx, type SelUji } from '../../../test/xlsx-fixture';
import type { AuthUser } from '../../common/guards/access';
import { ImportService, MAKS_BYTE } from './import.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'] };
const user: AuthUser = { sub: 'u-1', jenjang: ['SMKTR'], roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SMKTR' }] };
const tgl = new Date('2026-11-22T00:00:00.000Z');

const JUDUL: SelUji[] = ['No', 'Nama', 'KELAS', 'NIPD', 'JK', 'NISN', 'Tanggal Lahir', 'NIK'];
const siswa = (no: number, kelas: string): SelUji[] => [String(no), `SISWA UJI ${no}`, kelas, null, 'L', `010213663${no}`, '2010-04-14', 'RAHASIA'];
const berkas = (...data: SelUji[][]) => buatXlsx([['Daftar Peserta Didik'], JUDUL, ...data]);

/** Mengalirkan berkas dalam potongan kecil, seperti badan permintaan HTTP. */
async function* aliran(buf: Buffer, ukuran = 97) {
  for (let i = 0; i < buf.length; i += ukuran) yield buf.subarray(i, i + ukuran);
}

function buat(jenjang: string) {
  const log: Baris = { create: null, createMany: [] as Baris[], raw: [] as string[], batchUpdate: [] as Baris[], deleteMany: 0 };
  const batch = (x: Baris = {}) => ({
    id: 'b-1', jenis: 'SISWA_DAPODIK', nama_berkas: 'dapodik.xlsx', status: 'DIVALIDASI', total_baris: 2, baris_gagal: 0,
    id_pengunggah: 'u-1', created_at: tgl, updated_at: tgl, ...x,
  });
  const tx = {
    importBatch: {
      create: async ({ data }: Baris) => { log.create = data; return batch({ ...data, status: 'DIUNGGAH', total_baris: 0 }); },
      update: async (a: Baris) => { log.batchUpdate.push(a); return batch(); },
    },
    importBaris: {
      createMany: async ({ data }: Baris) => { log.createMany.push(data); return { count: data.length }; },
      deleteMany: async () => { log.deleteMany++; return { count: 0 }; },
    },
    $queryRaw: async (strings: TemplateStringsArray) => { log.raw.push(strings.join('?')); return []; },
  };
  const tenant = {
    jenjang,
    db: { importBatch: { findFirstOrThrow: async () => batch() } },
    transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx),
  };
  return { svc: new ImportService(tenant as never), log };
}

describe('ImportService.unggah jenis SISWA_DAPODIK (xlsx)', () => {
  it('membaca xlsx yang datang berpotongan-potongan, memetakan kolom Dapodik, dan memanggil validasi', async () => {
    const { svc, log } = buat('SMKTR');
    const r = await svc.unggah(aliran(berkas(siswa(1, 'KELAS XI TKR 1'), siswa(2, 'KELAS X TRO 3'))), 'SISWA_DAPODIK', undefined, user, aktor);
    expect(log.create).toMatchObject({ jenis: 'SISWA_DAPODIK', nama_berkas: 'dapodik.xlsx', id_pengunggah: 'u-1' });
    // Nomor baris = nomor baris Excel (judul di baris 2, data mulai baris 3).
    expect(log.createMany[0]).toEqual([
      { id_batch: 'b-1', no_baris: 3, data: { nama: 'SISWA UJI 1', kelas: 'KELAS XI TKR 1', jk: 'L', nisn: '0102136631', tanggal_lahir: '2010-04-14', tingkat: '11', peminatan: 'TKR', nama_rombel: 'XI TKR 1' } },
      { id_batch: 'b-1', no_baris: 4, data: { nama: 'SISWA UJI 2', kelas: 'KELAS X TRO 3', jk: 'L', nisn: '0102136632', tanggal_lahir: '2010-04-14', tingkat: '10', peminatan: 'TRO', nama_rombel: 'X TRO 3' } },
    ]);
    expect(log.raw.some((q: string) => q.includes('sp_validasi_import'))).toBe(true);
    expect(r.data.kolom_diabaikan).toEqual(expect.arrayContaining(['nik']));
    expect(JSON.stringify(log.createMany)).not.toContain('RAHASIA'); // NIK tidak pernah sampai ke staging
  });

  it('unit non-SMK tidak menurunkan peminatan dari nama kelas', async () => {
    const { svc, log } = buat('SMA');
    await svc.unggah(aliran(berkas(siswa(1, 'KELAS X IPA 1'))), 'SISWA_DAPODIK', 'a.xlsx', user, aktor);
    expect(log.createMany[0][0].data).toMatchObject({ tingkat: '10', nama_rombel: 'X IPA 1' });
    expect(log.createMany[0][0].data.peminatan).toBeUndefined();
  });

  it('berkas yang bukan xlsx: 400 berpesan jelas, staging dibuang, batch ditandai GAGAL', async () => {
    const { svc, log } = buat('SMKTR');
    const buf = Buffer.from('nisn,nama\n1,a\n');
    await expect(svc.unggah(aliran(buf), 'SISWA_DAPODIK', 'salah.xlsx', user, aktor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.unggah(aliran(buf), 'SISWA_DAPODIK', 'salah.xlsx', user, aktor)).rejects.toThrow(/bukan \.xlsx/);
    expect(log.deleteMany).toBeGreaterThan(0);
    expect(log.batchUpdate[0]).toMatchObject({ data: { status: 'GAGAL' } });
  });

  it('berkas tanpa baris judul Dapodik ditolak 400', async () => {
    const { svc } = buat('SMKTR');
    const buf = buatXlsx([['A', 'B'], ['1', '2']]);
    await expect(svc.unggah(aliran(buf), 'SISWA_DAPODIK', 'x.xlsx', user, aktor)).rejects.toThrow(/Baris judul Dapodik tidak ditemukan/);
  });

  it('melebihi batas ukuran: 413 dan batch ditandai GAGAL', async () => {
    const { svc, log } = buat('SMKTR');
    async function* besar() { yield Buffer.alloc(MAKS_BYTE + 1); }
    await expect(svc.unggah(besar(), 'SISWA_DAPODIK', 'besar.xlsx', user, aktor)).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(log.batchUpdate[0]).toMatchObject({ data: { status: 'GAGAL' } });
  });
});
