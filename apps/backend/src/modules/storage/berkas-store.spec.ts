import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { bacaKonfigDisk, BerkasHilangError, DiskStore } from './berkas-store';

// DiskStore (USL-018) diuji pada folder sementara sungguhan: penulisan atomik, baca, hapus, dan penjagaan path traversal.
describe('bacaKonfigDisk', () => {
  it('kosong atau hanya spasi = null; terisi = path absolut', () => {
    expect(bacaKonfigDisk({})).toBeNull();
    expect(bacaKonfigDisk({ BERKAS_DIR: '   ' })).toBeNull();
    expect(bacaKonfigDisk({ BERKAS_DIR: './data/berkas' })).toBe(resolve('./data/berkas'));
  });
});

describe('DiskStore', () => {
  let dir: string;
  let store: DiskStore;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'siakad-disk-'));
    store = new DiskStore(dir);
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const baca = async (r: Readable) => {
    const bagian: Buffer[] = [];
    for await (const c of r) bagian.push(c as Buffer);
    return Buffer.concat(bagian).toString();
  };

  it('simpan lalu baca mengembalikan isi yang sama; folder bertingkat dibuat otomatis', async () => {
    await store.simpan('smp/absensi/2026/abc', Readable.from(['isi ', 'berkas']), 'application/pdf');
    expect(await baca(await store.baca('smp/absensi/2026/abc'))).toBe('isi berkas');
    expect(store.bucket).toBe('disk');
  });

  it('tidak ada berkas sementara yang tertinggal setelah sukses', async () => {
    await store.simpan('sd/arsip/2026/x', Readable.from(['a']), 'image/png');
    expect(await readdir(join(dir, 'sd/arsip/2026'))).toEqual(['x']);
  });

  it('aliran yang gagal: galat diteruskan, tidak ada objek utuh dan tidak ada berkas sementara', async () => {
    async function* rusak(): AsyncGenerator<Buffer> {
      yield Buffer.from('setengah');
      throw new Error('koneksi putus');
    }
    await expect(store.simpan('sd/arsip/2026/y', Readable.from(rusak()), 'image/png')).rejects.toThrow('koneksi putus');
    await expect(store.baca('sd/arsip/2026/y')).rejects.toBeInstanceOf(BerkasHilangError);
    expect(await readdir(join(dir, 'sd/arsip/2026'))).toEqual([]);
  });

  it('baca berkas yang tidak ada = BerkasHilangError', async () => {
    await expect(store.baca('sd/arsip/2026/tidak-ada')).rejects.toBeInstanceOf(BerkasHilangError);
    await expect(store.baca('sd')).rejects.toBeInstanceOf(BerkasHilangError);
  });

  it('hapus menghapus objek; menghapus yang tidak ada tidak melempar', async () => {
    await store.simpan('sd/arsip/2026/z', Readable.from(['a']), 'image/png');
    await store.hapus(['sd/arsip/2026/z', 'sd/arsip/2026/tidak-ada']);
    await expect(store.baca('sd/arsip/2026/z')).rejects.toBeInstanceOf(BerkasHilangError);
  });

  it('kunci yang keluar dari folder penyimpanan ditolak (simpan, baca, hapus)', async () => {
    await expect(store.simpan('../luar', Readable.from(['a']), 'image/png')).rejects.toThrow(/di luar folder/);
    await expect(store.baca('../../etc/passwd')).rejects.toThrow(/di luar folder/);
    await expect(store.hapus(['sd/../../luar'])).rejects.toThrow(/di luar folder/);
    // Folder lain yang namanya diawali sama dengan folder penyimpanan juga di luar.
    await expect(store.baca(`../${dir.split(/[\\/]/).pop()}-lain/x`)).rejects.toThrow(/di luar folder/);
    expect(await readFile(join(dir, '.'), { encoding: 'utf8' }).catch(() => 'folder')).toBe('folder');
  });
});
