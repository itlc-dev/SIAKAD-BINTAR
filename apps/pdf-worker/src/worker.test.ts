import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GalatKirim, kirimPdf, type Fetcher } from './kirim';
import { jobSah, opsiRedis } from './koneksi';

const ID = '22222222-2222-4222-8222-222222222222';
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46]);

describe('opsiRedis', () => {
  it('mengurai URL dan mematikan batas percobaan per perintah (syarat worker BullMQ)', () => {
    assert.deepEqual(opsiRedis('redis://:rahasia@h:6380/1'), { host: 'h', port: 6380, password: 'rahasia', db: 1, maxRetriesPerRequest: null });
    assert.equal(opsiRedis(''), null);
    assert.equal(opsiRedis('http://x'), null);
  });
});

describe('jobSah', () => {
  const dasar = { id_storage: ID, jenjang: 'SMP', nama_berkas: 'rapor.pdf', html: '<p>x</p>' };
  it('menerima job yang lengkap dan menolak yang rusak', () => {
    assert.equal(jobSah(dasar), true);
    assert.equal(jobSah({ ...dasar, id_storage: 'bukan-uuid' }), false);
    assert.equal(jobSah({ ...dasar, html: '' }), false);
    assert.equal(jobSah({ ...dasar, html: 'x'.repeat(5_000_001) }), false);
    assert.equal(jobSah({ ...dasar, jenjang: 1 }), false);
    assert.equal(jobSah(null), false);
    assert.equal(jobSah('teks'), false);
  });
});

describe('kirimPdf', () => {
  const buat = (status: number, isi = '') => {
    const panggilan: { url: string; init: Parameters<Fetcher>[1] }[] = [];
    const fetcher: Fetcher = async (url, init) => {
      panggilan.push({ url, init });
      return { ok: status >= 200 && status < 300, status, text: async () => isi };
    };
    return { fetcher, panggilan };
  };

  it('PUT ke endpoint internal dengan token dan tipe application/pdf', async () => {
    const { fetcher, panggilan } = buat(200);
    assert.equal(await kirimPdf('http://api:3000/', 'tok', ID, PDF, fetcher), 'dilampirkan');
    assert.equal(panggilan[0]!.url, `http://api:3000/api/v1/internal/pdf/${ID}`);
    assert.equal(panggilan[0]!.init.method, 'PUT');
    assert.deepEqual(panggilan[0]!.init.headers, { 'Content-Type': 'application/pdf', 'X-Internal-Token': 'tok' });
    assert.equal(panggilan[0]!.init.body, PDF);
  });

  it('409 (sudah dilampirkan) bukan kegagalan; status lain melempar GalatKirim agar BullMQ mengulang', async () => {
    assert.equal(await kirimPdf('http://a', 't', ID, PDF, buat(409).fetcher), 'sudah-ada');
    await assert.rejects(kirimPdf('http://a', 't', ID, PDF, buat(401, 'Token internal tidak sah').fetcher), (e: unknown) => e instanceof GalatKirim && e.status === 401 && /401/.test(e.message));
    await assert.rejects(kirimPdf('http://a', 't', ID, PDF, buat(503).fetcher), GalatKirim);
  });
});

describe('cariPeramban (BUG: pdf-worker gagal bila PUPPETEER_EXECUTABLE_PATH kosong)', () => {
  it('nilai env yang diisi menang', async () => {
    const { cariPeramban } = await import('./peramban');
    assert.equal(cariPeramban('  D:/chrome.exe ', () => true), 'D:/chrome.exe');
  });

  it('env kosong: memilih kandidat pertama yang ada, urut prioritas Edge lalu Chrome', async () => {
    const { cariPeramban, KANDIDAT_PERAMBAN } = await import('./peramban');
    assert.equal(cariPeramban('', () => true), KANDIDAT_PERAMBAN[0]);
    assert.equal(cariPeramban(undefined, (p) => p.includes('Google/Chrome/Application')), 'C:/Program Files/Google/Chrome/Application/chrome.exe');
  });

  it('tidak ada yang ditemukan: undefined (Puppeteer memakai unduhannya sendiri)', async () => {
    const { cariPeramban } = await import('./peramban');
    assert.equal(cariPeramban('', () => false), undefined);
  });
});
