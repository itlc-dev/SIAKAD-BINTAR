import {
  BadRequestException, ConflictException, HttpException, NotFoundException, ServiceUnavailableException, UnprocessableEntityException,
} from '@nestjs/common';
import type { Request } from 'express';
import { BerkasService } from './berkas.service';
import { CaptchaService } from './captcha.service';
import { PendaftarService } from './pendaftar.service';
import { PeriodeService } from './periode.service';
import type { DaftarDto } from './ppdb.dto';
import { PpdbRateLimiter } from './ppdb-rate-limiter';
import { bacaPersyaratan, hariIniWib, keTanggal, kunciNik, parseTanggal } from './ppdb.shared';

// Basis data ditiru. Yang diuji: aturan alur (status, kuota, berkas wajib), penjagaan akses jenjang, dan bahwa NIK hanya lewat
// fungsi enkripsi database. Perilaku SQL sungguhan (kunci baris, trigger, fungsi finalisasi) diuji lewat skrip live terhadap Postgres.

const AKTOR = { id: '22222222-2222-4222-8222-222222222222', roles: ['ADMIN_JENJANG'], ip: '10.0.0.1' };
const ID = '11111111-1111-4111-8111-111111111111';

interface Panggilan { teks: string; nilai: unknown[] }
const rapikan = (s: TemplateStringsArray) => s.join('?').replace(/\s+/g, ' ').trim();

/**
 * Transaksi tiruan: `$queryRaw` mengambil jawaban dari antrean sesuai urutan panggilan, `$executeRaw` mengembalikan 1.
 * Semua SQL dicatat. `model` memuat tiruan delegasi Prisma yang dibutuhkan test.
 */
function tx(jawaban: unknown[][] = [], model: Record<string, unknown> = {}) {
  const sql: Panggilan[] = [];
  /** Pemasangan identitas aktor (set_config) dicatat terpisah supaya indeks `sql` hanya berisi query bisnis. */
  const aktor: Panggilan[] = [];
  const antre = [...jawaban];
  const obj = {
    $queryRaw: async (s: TemplateStringsArray, ...nilai: unknown[]) => { sql.push({ teks: rapikan(s), nilai }); return antre.shift() ?? []; },
    $executeRaw: async (s: TemplateStringsArray, ...nilai: unknown[]) => {
      const p = { teks: rapikan(s), nilai };
      (p.teks.includes('set_config') ? aktor : sql).push(p);
      return 1;
    },
    ...model,
  };
  return { obj, sql, aktor };
}

function prismaDengan(t: ReturnType<typeof tx>, yayasan: Record<string, unknown> = {}) {
  return { yayasan: { ...t.obj, $transaction: async (fn: (x: unknown) => unknown) => fn(t.obj), ...yayasan } } as never;
}

const tenant = (jenjang = 'SD', t?: ReturnType<typeof tx>) =>
  ({ jenjang, transaksi: async (_a: unknown, fn: (x: unknown) => unknown) => fn((t ?? tx()).obj) }) as never;

const periodeBuka = (o: Record<string, unknown> = {}) => ({
  id: ID,
  status: 'DIBUKA',
  tahun_ajaran: '2026/2027',
  tgl_buka: parseTanggal('2026-11-01')!,
  tgl_tutup: parseTanggal('2099-12-30')!,
  persyaratan: [{ jenis_berkas: 'KK', nama: 'Kartu Keluarga', wajib: true }],
  unit_jenjang: { kode_jenjang: 'SMKTR' },
  ...o,
});

describe('helper PPDB', () => {
  it('parseTanggal menolak tanggal yang tidak ada di kalender', () => {
    expect(keTanggal(parseTanggal('2024-02-29')!)).toBe('2024-02-29');
    expect(parseTanggal('2026-02-29')).toBeNull();
    expect(parseTanggal('2026-13-01')).toBeNull();
    expect(parseTanggal('bukan')).toBeNull();
  });

  it('hariIniWib memakai tanggal WIB (UTC+7), bukan UTC', () => {
    // 2026-11-07 20:00 UTC = 2026-11-08 03:00 WIB
    expect(keTanggal(hariIniWib(Date.UTC(2026, 10, 7, 20, 0)))).toBe('2026-11-08');
    expect(keTanggal(hariIniWib(Date.UTC(2026, 10, 7, 16, 59)))).toBe('2026-11-07');
  });

  it('bacaPersyaratan membuang entri rusak dan menganggap selain true sebagai tidak wajib', () => {
    expect(bacaPersyaratan('bukan array')).toEqual([]);
    expect(bacaPersyaratan([{ jenis_berkas: 'KK', nama: 'KK', wajib: 'ya' }, { jenis_berkas: 1 }, null])).toEqual([
      { jenis_berkas: 'KK', nama: 'KK', wajib: false },
    ]);
  });

  it('kunciNik: 503 bila salah satu kunci kosong', () => {
    expect(() => kunciNik({ NIK_ENCRYPTION_KEY: 'a' })).toThrow(ServiceUnavailableException);
    expect(() => kunciNik({ NIK_ENCRYPTION_KEY: ' ', NIK_HMAC_KEY: 'b' })).toThrow(ServiceUnavailableException);
    expect(kunciNik({ NIK_ENCRYPTION_KEY: 'a', NIK_HMAC_KEY: 'b' })).toEqual({ enkripsi: 'a', hmac: 'b' });
  });
});

describe('CaptchaService', () => {
  const dengan = (kunci: string | undefined, balas: () => Promise<Response>, produksi = false) => {
    const c = new CaptchaService();
    c.kunci = () => kunci;
    c.produksi = () => produksi;
    c.fetcher = balas as never;
    return c;
  };
  const json = (b: unknown, status = 200) => async () => new Response(JSON.stringify(b), { status });
  const takBolehDipanggil = async (): Promise<Response> => { throw new Error('tidak boleh dipanggil'); };

  it('tanpa kunci server di laptop pengembang: dilewati', async () => {
    await expect(dengan(undefined, takBolehDipanggil).verifikasi(undefined, '1.1.1.1')).resolves.toBeUndefined();
  });
  it('tanpa kunci server di produksi: 503, tidak pernah dilewati diam-diam (BUG-014)', async () => {
    const c = dengan(undefined, takBolehDipanggil, true);
    await expect(c.verifikasi('tok', '1.1.1.1')).rejects.toThrow(ServiceUnavailableException);
    // Panggilan kedua (peringatan sudah tercatat) tetap ditolak.
    await expect(c.verifikasi(undefined, undefined)).rejects.toThrow('captcha belum dikonfigurasi');
  });
  it('produksi dibaca dari NODE_ENV', () => {
    const asli = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      expect(new CaptchaService().produksi()).toBe(true);
      process.env.NODE_ENV = 'development';
      expect(new CaptchaService().produksi()).toBe(false);
    } finally {
      process.env.NODE_ENV = asli;
    }
  });
  it('kunci ada tetapi token kosong: 400', async () => {
    await expect(dengan('s', json({ success: true })).verifikasi(undefined, undefined)).rejects.toThrow(BadRequestException);
  });
  it('token sah lolos; token ditolak penyedia: 400', async () => {
    await expect(dengan('s', json({ success: true })).verifikasi('tok', '1.1.1.1')).resolves.toBeUndefined();
    await expect(dengan('s', json({ success: false })).verifikasi('tok', '1.1.1.1')).rejects.toThrow('Captcha tidak valid');
  });
  it('penyedia tidak bisa dihubungi atau membalas galat: 503, bukan salah pendaftar', async () => {
    await expect(dengan('s', async () => { throw new Error('jaringan putus'); }).verifikasi('tok', undefined)).rejects.toThrow(ServiceUnavailableException);
    await expect(dengan('s', json({}, 500)).verifikasi('tok', undefined)).rejects.toThrow(ServiceUnavailableException);
  });
});

describe('PeriodeService', () => {
  describe('publik', () => {
    it('hanya DIBUKA dan dalam rentang tanggal; jenjang disaring bila diminta; hasil tidak membawa kuota atau jumlah', async () => {
      let where: Record<string, unknown> = {};
      const findMany = async (a: { where: Record<string, unknown> }) => { where = a.where; return [periodeBuka({ nama_periode: 'Gelombang 1' })]; };
      const svc = new PeriodeService(prismaDengan(tx(), { ppdbPeriode: { findMany } }), tenant());
      const r = await svc.publik({ jenjang: 'SMKTR' });
      expect(where).toMatchObject({ status: 'DIBUKA', unit_jenjang: { kode_jenjang: 'SMKTR' } });
      expect(where.tgl_buka).toHaveProperty('lte');
      expect(where.tgl_tutup).toHaveProperty('gte');
      expect(r.data).toEqual([expect.objectContaining({ id: ID, jenjang: 'SMKTR', tgl_buka: '2026-11-01', tgl_tutup: '2099-12-30' })]);
      expect(r.data[0]).not.toHaveProperty('kuota');
    });
  });

  describe('buat', () => {
    const dto = { tahun_ajaran: '2026/2027', nama_periode: 'G1', tgl_buka: '2026-11-01', tgl_tutup: '2026-11-30', kuota: 100 };
    const svc = (unit: unknown = { id: 'u-1' }, create = async (a: { data: Record<string, unknown> }) => ({ ...periodeBuka(), ...a.data, created_at: new Date(), updated_at: new Date() })) =>
      new PeriodeService(prismaDengan(tx([], { ppdbPeriode: { create } }), { unitJenjang: { findUnique: async () => unit } }), tenant('SMKTR'));

    it('tgl_tutup sebelum tgl_buka: 422', async () => {
      await expect(svc().buat({ ...dto, tgl_tutup: '2026-10-31' }, AKTOR)).rejects.toThrow(UnprocessableEntityException);
    });
    it('tanggal yang tidak ada di kalender: 422', async () => {
      await expect(svc().buat({ ...dto, tgl_buka: '2026-02-30' }, AKTOR)).rejects.toThrow(/tidak ada di kalender/);
    });
    it('tahun ajaran harus berurutan', async () => {
      await expect(svc().buat({ ...dto, tahun_ajaran: '2026/2028' }, AKTOR)).rejects.toThrow(/berurutan/);
    });
    it('jenis_berkas kembar pada persyaratan ditolak', async () => {
      const p = { jenis_berkas: 'KK', nama: 'KK', wajib: true };
      await expect(svc().buat({ ...dto, persyaratan: [p, p] }, AKTOR)).rejects.toThrow(/kembar/);
    });
    it('unit jenjang tidak ada: 422', async () => {
      await expect(svc(null).buat(dto, AKTOR)).rejects.toThrow(/belum ada/);
    });
    it('berhasil: status awal DRAFT, jenjang dari header (bukan dari body)', async () => {
      let data: Record<string, unknown> = {};
      const r = await svc({ id: 'u-1' }, async (a) => { data = a.data; return { ...periodeBuka({ status: 'DRAFT' }), ...a.data, created_at: new Date(), updated_at: new Date() } as never; }).buat(dto, AKTOR);
      expect(data).toMatchObject({ id_unit_jenjang: 'u-1', status: 'DRAFT', kuota: 100 });
      expect(r.data.status).toBe('DRAFT');
    });
  });

  describe('ubah', () => {
    const lama = (o: Record<string, unknown> = {}) => ({ ...periodeBuka({ status: 'DRAFT' }), kuota: 50, nama_periode: 'G1', created_at: new Date(), updated_at: new Date(), ...o });
    const svc_ = () => svc();
    function svc(o: { kunci?: unknown[]; lama?: Record<string, unknown>; dipakai?: number; update?: (a: { data: Record<string, unknown> }) => unknown } = {}) {
      const t = tx([o.kunci ?? [{ id: ID }]], {
        ppdbPeriode: { findUniqueOrThrow: async () => lama(o.lama), update: async (a: { data: Record<string, unknown> }) => (o.update ? o.update(a) : { ...lama(o.lama), ...a.data }) },
        ppdbPendaftar: { count: async () => o.dipakai ?? 0, groupBy: async () => [] },
      });
      return { svc: new PeriodeService(prismaDengan(t, { ppdbPendaftar: { groupBy: async () => [] } }), tenant('SMKTR')), t };
    }

    it('periode jenjang lain atau tidak ada: 404 (dikunci dengan filter jenjang)', async () => {
      const { svc: s, t } = svc({ kunci: [] });
      await expect(s.ubah(ID, { nama_periode: 'x' }, AKTOR)).rejects.toThrow(NotFoundException);
      expect(t.sql[0]!.teks).toContain('FOR UPDATE OF per');
      expect(t.sql[0]!.nilai).toContain('SMKTR');
    });
    it('identitas aktor dipasang di awal transaksi (untuk trigger audit dan fungsi SQL)', async () => {
      const { svc, t } = svc_();
      await svc.ubah(ID, { nama_periode: 'x' }, AKTOR);
      expect(t.aktor[0]!.nilai).toEqual([AKTOR.id, 'ADMIN_JENJANG', '10.0.0.1']);
    });
    it('SELESAI tidak bisa diubah', async () => {
      await expect(svc({ lama: { status: 'SELESAI' } }).svc.ubah(ID, { nama_periode: 'x' }, AKTOR)).rejects.toThrow(/SELESAI/);
    });
    it('lompatan status yang tidak diizinkan: 409 (DRAFT -> DITUTUP)', async () => {
      await expect(svc().svc.ubah(ID, { status: 'DITUTUP' }, AKTOR)).rejects.toThrow(ConflictException);
    });
    it('DRAFT -> DIBUKA sah; DITUTUP -> DIBUKA sah (perpanjangan)', async () => {
      const a = await svc().svc.ubah(ID, { status: 'DIBUKA' }, AKTOR);
      expect(a.data.status).toBe('DIBUKA');
      const b = await svc({ lama: { status: 'DITUTUP' } }).svc.ubah(ID, { status: 'DIBUKA' }, AKTOR);
      expect(b.data.status).toBe('DIBUKA');
    });
    it('membuka periode yang tgl_tutup-nya sudah lewat: 422, kecuali tgl_tutup diperpanjang pada permintaan yang sama', async () => {
      const lewat = { tgl_tutup: parseTanggal('2020-01-01')!, tgl_buka: parseTanggal('2019-12-01')! };
      await expect(svc({ lama: lewat }).svc.ubah(ID, { status: 'DIBUKA' }, AKTOR)).rejects.toThrow(/sudah lewat/);
      const r = await svc({ lama: lewat }).svc.ubah(ID, { status: 'DIBUKA', tgl_tutup: '2099-12-31' }, AKTOR);
      expect(r.data.status).toBe('DIBUKA');
    });
    it('kuota tidak boleh di bawah jumlah yang sudah diterima', async () => {
      await expect(svc({ dipakai: 8 }).svc.ubah(ID, { kuota: 7 }, AKTOR)).rejects.toThrow(/di bawah jumlah yang sudah diterima \(8\)/);
      await expect(svc({ dipakai: 8 }).svc.ubah(ID, { kuota: 8 }, AKTOR)).resolves.toBeDefined();
    });
    it('rentang tanggal digabung dengan nilai lama sebelum divalidasi', async () => {
      await expect(svc().svc.ubah(ID, { tgl_buka: '2099-12-31' }, AKTOR)).rejects.toThrow(/tgl_tutup tidak boleh sebelum tgl_buka/);
    });
  });
});

describe('PendaftarService', () => {
  const dto: DaftarDto = {
    id_ppdb_periode: ID, nama_lengkap: 'Budi Santoso', nik: '1271010101010001', tempat_lahir: 'Medan', tanggal_lahir: '2012-05-17',
    jenis_kelamin: 'L', agama: 'Islam', alamat: 'Jl. Mawar 1', no_hp_ortu: '081234567890',
  };
  const kunci = { NIK_ENCRYPTION_KEY: 'kunci-enkripsi-uji', NIK_HMAC_KEY: 'kunci-hmac-uji' };
  let lama: NodeJS.ProcessEnv;
  beforeEach(() => { lama = { ...process.env }; Object.assign(process.env, kunci); });
  afterEach(() => { process.env = lama; });

  function buat(o: { periode?: unknown; insert?: unknown[]; captcha?: Partial<CaptchaService>; limiter?: PpdbRateLimiter; t?: ReturnType<typeof tx>; model?: Record<string, unknown>; tenantT?: ReturnType<typeof tx> } = {}) {
    const t = o.t ?? tx([o.insert ?? [{ id: ID, no_pendaftaran: 'PPDB-2627-SMKTR-00001' }]]);
    const captcha = Object.assign(new CaptchaService(), { kunci: () => undefined }, o.captcha);
    const limiter = o.limiter ?? new PpdbRateLimiter();
    const periode = o.periode === undefined ? periodeBuka() : o.periode;
    const prisma = prismaDengan(t, { ppdbPeriode: { findUnique: async () => periode }, ...o.model });
    return { svc: new PendaftarService(prisma, tenant('SMKTR', o.tenantT), captcha, limiter), t };
  }

  describe('daftar', () => {
    it('berhasil: nomor dari database, NIK hanya lewat pgp_sym_encrypt dan HMAC (kunci terikat, tidak ada NIK polos di teks SQL)', async () => {
      const { svc, t } = buat();
      const r = await svc.daftar(dto, '1.2.3.4');
      expect(r.data).toMatchObject({ id: ID, no_pendaftaran: 'PPDB-2627-SMKTR-00001', status_pendaftaran: 'DAFTAR' });
      expect(r.data.persyaratan).toHaveLength(1);
      const q = t.sql[0]!;
      expect(q.teks).toContain('ext.pgp_sym_encrypt(?::text, ?::text)');
      expect(q.teks).toContain("ext.hmac(?::text, ?::text, 'sha256')");
      expect(q.teks).toContain("nextval('schema_yayasan.seq_ppdb_pendaftaran')");
      expect(q.teks).not.toContain(dto.nik);
      expect(q.nilai).toEqual(expect.arrayContaining([dto.nik, kunci.NIK_ENCRYPTION_KEY, kunci.NIK_HMAC_KEY, 'PPDB-2627-SMKTR-']));
    });
    it('dibatasi laju per IP: lewat batas = 429, sebelum menyentuh database', async () => {
      const limiter = new PpdbRateLimiter();
      limiter.maks = 1;
      const baris = { id: ID, no_pendaftaran: 'PPDB-2627-SMKTR-00001' };
      const { svc, t } = buat({ limiter, t: tx([[baris], [baris]]) });
      await svc.daftar(dto, '9.9.9.9');
      const e = await svc.daftar(dto, '9.9.9.9').catch((x: unknown) => x);
      expect(e).toBeInstanceOf(HttpException);
      expect((e as HttpException).getStatus()).toBe(429);
      expect(t.sql).toHaveLength(1);
      await expect(svc.daftar(dto, '8.8.8.8')).resolves.toBeDefined(); // IP lain tidak terdampak
    });
    it('tanggal lahir di masa depan atau tidak ada di kalender: 422', async () => {
      const { svc } = buat();
      await expect(svc.daftar({ ...dto, tanggal_lahir: '2999-01-01' }, undefined)).rejects.toThrow(/masa depan/);
      await expect(svc.daftar({ ...dto, tanggal_lahir: '2012-02-30' }, undefined)).rejects.toThrow(/kalender/);
    });
    it('kunci NIK belum dikonfigurasi: 503 dan tidak ada yang ditulis', async () => {
      delete process.env.NIK_HMAC_KEY;
      const { svc, t } = buat();
      await expect(svc.daftar(dto, undefined)).rejects.toThrow(ServiceUnavailableException);
      expect(t.sql).toHaveLength(0);
    });
    it('captcha ditolak: tidak ada yang ditulis', async () => {
      const { svc, t } = buat({ captcha: { verifikasi: async () => { throw new BadRequestException('Captcha tidak valid, ulangi'); } } });
      await expect(svc.daftar(dto, undefined)).rejects.toThrow('Captcha tidak valid');
      expect(t.sql).toHaveLength(0);
    });
    it.each([
      ['periode tidak ada', null, /tidak sedang dibuka/],
      ['periode DRAFT', periodeBuka({ status: 'DRAFT' }), /tidak sedang dibuka/],
      ['periode DITUTUP', periodeBuka({ status: 'DITUTUP' }), /tidak sedang dibuka/],
      ['belum tanggal buka', periodeBuka({ tgl_buka: parseTanggal('2999-01-01')!, tgl_tutup: parseTanggal('2999-02-01')! }), /baru dibuka pada 2999-01-01/],
      ['lewat tanggal tutup', periodeBuka({ tgl_buka: parseTanggal('2020-01-01')!, tgl_tutup: parseTanggal('2020-02-01')! }), /sudah ditutup/],
    ])('%s: 409 tanpa menulis', async (_n, periode, pesan) => {
      const { svc, t } = buat({ periode });
      await expect(svc.daftar(dto, undefined)).rejects.toThrow(pesan);
      await expect(svc.daftar(dto, undefined)).rejects.toThrow(ConflictException);
      expect(t.sql).toHaveLength(0);
    });
    it('NIK yang sama pada periode yang sama (unik nik_hash): 409 dengan pesan yang jelas', async () => {
      const t = tx();
      t.obj.$queryRaw = async () => { throw Object.assign(new Error('unique'), { code: 'P2010', meta: { code: '23505' } }); };
      const { svc } = buat({ t });
      await expect(svc.daftar(dto, undefined)).rejects.toThrow('NIK ini sudah terdaftar pada periode PPDB ini');
    });
    it('galat database lain diteruskan apa adanya', async () => {
      const t = tx();
      t.obj.$queryRaw = async () => { throw new Error('koneksi putus'); };
      await expect(buat({ t }).svc.daftar(dto, undefined)).rejects.toThrow('koneksi putus');
    });
  });

  describe('lacak', () => {
    const q = { no_pendaftaran: 'PPDB-2627-SMKTR-00001', tanggal_lahir: '2012-05-17' };
    const lacak = (hasil: unknown, limiter?: PpdbRateLimiter) => {
      let where: Record<string, unknown> = {};
      const model = { ppdbPendaftar: { findFirst: async (a: { where: Record<string, unknown> }) => { where = a.where; return hasil; } } };
      return { svc: buat({ model, limiter }).svc, where: () => where };
    };
    it('mengembalikan hanya status (tanpa biodata atau id)', async () => {
      const { svc, where } = lacak({ status_pendaftaran: 'DITERIMA' });
      const r = await svc.lacak(q, '1.1.1.1');
      expect(r.data).toEqual({ status_pendaftaran: 'DITERIMA' });
      expect(where()).toMatchObject({ no_pendaftaran: q.no_pendaftaran, tanggal_lahir: parseTanggal('2012-05-17') });
    });
    it('tidak cocok atau tanggal mustahil: pesan SAMA (tidak membocorkan bagian yang benar)', async () => {
      const a = await lacak(null).svc.lacak(q, undefined).catch((e: Error) => e.message);
      const b = await lacak({ x: 1 }).svc.lacak({ ...q, tanggal_lahir: '2012-02-31' }, undefined).catch((e: Error) => e.message);
      expect(a).toBe('Nomor pendaftaran atau tanggal lahir tidak cocok');
      expect(b).toBe(a);
    });
    it('dibatasi laju: 429', async () => {
      const limiter = new PpdbRateLimiter();
      limiter.maks = 1;
      const { svc } = lacak({ status_pendaftaran: 'DAFTAR' }, limiter);
      await svc.lacak(q, '7.7.7.7');
      await expect(svc.lacak(q, '7.7.7.7')).rejects.toThrow(HttpException);
    });
  });

  describe('seleksi', () => {
    const pendaftar = (status = 'VERIFIKASI') => [{ id: ID, status_pendaftaran: status, id_ppdb_periode: 'per-1' }];
    const periode = (o: Record<string, unknown> = {}) => [{ status: 'DITUTUP', kuota: 2, persyaratan: [{ jenis_berkas: 'KK', nama: 'KK', wajib: true }, { jenis_berkas: 'FOTO', nama: 'Foto', wajib: false }], ...o }];
    function seleksi(o: { p?: unknown[]; per?: unknown[]; valid?: string[]; dipakai?: number } = {}) {
      const dibuat: Record<string, unknown>[] = [];
      const diubah: Record<string, unknown>[] = [];
      const t = tx([o.p ?? pendaftar(), o.per ?? periode()], {
        ppdbBerkas: { findMany: async () => (o.valid ?? ['KK']).map((j) => ({ jenis_berkas: j })) },
        ppdbPendaftar: { count: async (a: { where: Record<string, unknown> }) => { diubah.push({ hitung: a.where }); return o.dipakai ?? 0; }, update: async (a: { data: Record<string, unknown> }) => { diubah.push(a.data); return {}; } },
        ppdbSeleksi: { create: async (a: { data: Record<string, unknown> }) => { dibuat.push(a.data); return { id: 'sel-1' }; } },
      });
      return { svc: buat({ t }).svc, t, dibuat, diubah };
    }

    it('pendaftar jenjang lain atau tidak ada: 404; kunci baris dengan filter jenjang', async () => {
      const { svc, t } = seleksi({ p: [] });
      await expect(svc.seleksi(ID, { hasil: 'DITERIMA' }, AKTOR)).rejects.toThrow(NotFoundException);
      expect(t.sql[0]!.teks).toContain('FOR UPDATE OF pd');
      expect(t.sql[0]!.nilai).toContain('SMKTR');
    });
    it('periode dikunci setelah pendaftar (kuota tidak bisa terlampaui oleh dua seleksi bersamaan)', async () => {
      const { svc, t } = seleksi();
      await svc.seleksi(ID, { hasil: 'DITERIMA' }, AKTOR);
      expect(t.sql[1]!.teks).toMatch(/FROM schema_yayasan\.ppdb_periode .* FOR UPDATE$/);
    });
    it('DITERIMA: status pendaftar menjadi DITERIMA, penilai dari JWT', async () => {
      const { svc, dibuat, diubah } = seleksi();
      const r = await svc.seleksi(ID, { hasil: 'DITERIMA', nilai_seleksi: 87.5 }, AKTOR);
      expect(r.data).toMatchObject({ hasil: 'DITERIMA', status_pendaftaran: 'DITERIMA' });
      expect(dibuat[0]).toMatchObject({ id_penilai: AKTOR.id, nilai_seleksi: 87.5, hasil: 'DITERIMA' });
      expect(diubah.at(-1)).toEqual({ status_pendaftaran: 'DITERIMA' });
    });
    it('DITOLAK tidak memeriksa berkas ataupun kuota', async () => {
      const { svc } = seleksi({ valid: [], dipakai: 99 });
      expect((await svc.seleksi(ID, { hasil: 'DITOLAK' }, AKTOR)).data.status_pendaftaran).toBe('DITOLAK');
    });
    it('CADANGAN: status pendaftar tetap VERIFIKASI', async () => {
      const { svc } = seleksi({ valid: [] });
      expect((await svc.seleksi(ID, { hasil: 'CADANGAN' }, AKTOR)).data.status_pendaftaran).toBe('VERIFIKASI');
    });
    it('DITERIMA ditolak bila berkas WAJIB belum VALID (berkas opsional tidak dihitung)', async () => {
      const { svc, dibuat } = seleksi({ valid: ['FOTO'] });
      await expect(svc.seleksi(ID, { hasil: 'DITERIMA' }, AKTOR)).rejects.toThrow('Berkas wajib belum VALID: KK');
      expect(dibuat).toHaveLength(0);
    });
    it('kuota penuh: 409; kuota dihitung tanpa pendaftar yang sedang diseleksi (diseleksi ulang tidak makan dua kursi)', async () => {
      const { svc, diubah } = seleksi({ dipakai: 2 });
      await expect(svc.seleksi(ID, { hasil: 'DITERIMA' }, AKTOR)).rejects.toThrow('Kuota penuh (2/2)');
      expect(diubah[0]).toMatchObject({ hitung: { NOT: { id: ID }, status_pendaftaran: { in: ['DITERIMA', 'DAFTAR_ULANG'] } } });
      const sisa = seleksi({ dipakai: 1 });
      await expect(sisa.svc.seleksi(ID, { hasil: 'DITERIMA' }, AKTOR)).resolves.toBeDefined();
    });
    it.each(['DAFTAR_ULANG', 'MUNDUR'])('pendaftar %s tidak bisa diseleksi lagi: 409', async (st) => {
      await expect(seleksi({ p: pendaftar(st) }).svc.seleksi(ID, { hasil: 'DITOLAK' }, AKTOR)).rejects.toThrow(ConflictException);
    });
    it.each(['DRAFT', 'SELESAI'])('periode %s: seleksi ditolak', async (st) => {
      await expect(seleksi({ per: periode({ status: st }) }).svc.seleksi(ID, { hasil: 'DITOLAK' }, AKTOR)).rejects.toThrow(/seleksi tidak dapat dilakukan/);
    });
    it('periode tanpa persyaratan wajib: DITERIMA langsung diizinkan dari status DAFTAR', async () => {
      const { svc } = seleksi({ p: pendaftar('DAFTAR'), per: periode({ persyaratan: [] }), valid: [] });
      expect((await svc.seleksi(ID, { hasil: 'DITERIMA' }, AKTOR)).data.status_pendaftaran).toBe('DITERIMA');
    });
  });

  describe('finalisasi', () => {
    it('memanggil sp_finalisasi_ppdb lewat transaksi jenjang dan mengembalikan ringkasan (tanpa SQL bebas dari klien)', async () => {
      const tJ = tx([[{ id_siswa: 's-1', id_user: 'u-1', nis: '2026001', nisn: '0123456789', jumlah_orang_tua: 2 }]]);
      const { svc } = buat({ tenantT: tJ });
      const r = await svc.finalisasi(ID, { nis: '2026001', nisn: '0123456789' }, AKTOR);
      expect(r.data).toEqual({ id_siswa: 's-1', id_user: 'u-1', nis: '2026001', nisn: '0123456789', jumlah_orang_tua: 2 });
      expect(tJ.sql[0]!.teks).toBe('SELECT * FROM sp_finalisasi_ppdb(?::uuid, ?::text, ?::text)');
      expect(tJ.sql[0]!.nilai).toEqual([ID, '2026001', '0123456789']);
    });
    it('nisn kosong dikirim sebagai NULL (fungsi memakai nisn dari pendaftaran)', async () => {
      const tJ = tx([[{ id_siswa: 's-1', id_user: 'u-1', nis: '1', nisn: '0123456789', jumlah_orang_tua: 0 }]]);
      await buat({ tenantT: tJ }).svc.finalisasi(ID, { nis: '1' }, AKTOR);
      expect(tJ.sql[0]!.nilai[2]).toBeNull();
    });
  });

  describe('detail dan NIK', () => {
    const baris = {
      id: ID, id_ppdb_periode: 'per-1', no_pendaftaran: 'PPDB-2627-SMKTR-00001', nama_lengkap: 'Budi', nisn: null, tempat_lahir: 'Medan',
      tanggal_lahir: parseTanggal('2012-05-17'), jenis_kelamin: 'L', agama: 'Islam', alamat: 'x', no_hp_ortu: '0812', nama_ayah: null, nama_ibu: null,
      pekerjaan_ayah: null, pekerjaan_ibu: null, asal_sekolah: null, status_pendaftaran: 'DAFTAR', created_at: new Date(), updated_at: new Date(),
      periode: { persyaratan: [{ jenis_berkas: 'KK', nama: 'KK', wajib: true }] },
      berkas: [{ id: 'b-1', jenis_berkas: 'KK', status_verifikasi: 'PENDING', catatan_verifikasi: null, id_verifikator: null, verified_at: null, storage_object: { original_filename: 'kk.pdf', mime_type: 'application/pdf' } }],
      seleksi: [],
    };

    it('detail memuat NIK tersamar dari database dan tidak pernah nik_enc, nik_hash, atau NIK polos', async () => {
      const t = tx([[{ nik: '1271********0001' }]]);
      let where: Record<string, unknown> = {};
      const { svc } = buat({ t, model: { ppdbPendaftar: { findFirst: async (a: { where: Record<string, unknown> }) => { where = a.where; return baris; } } } });
      const r = await svc.detail(ID);
      expect(r.data.nik_tersamar).toBe('1271********0001');
      expect(JSON.stringify(r.data)).not.toMatch(/nik_enc|nik_hash|1271010101010001/);
      expect(where).toMatchObject({ id: ID, periode: { unit_jenjang: { kode_jenjang: 'SMKTR' } } });
      expect(r.data.berkas[0]).toMatchObject({ nama_file: 'kk.pdf', status_verifikasi: 'PENDING' });
    });
    it('detail tetap tampil tanpa kunci NIK (nik_tersamar null)', async () => {
      delete process.env.NIK_ENCRYPTION_KEY;
      const { svc } = buat({ model: { ppdbPendaftar: { findFirst: async () => baris } } });
      expect((await svc.detail(ID)).data.nik_tersamar).toBeNull();
    });
    it('pendaftar jenjang lain: 404', async () => {
      const { svc } = buat({ model: { ppdbPendaftar: { findFirst: async () => null } } });
      await expect(svc.detail(ID)).rejects.toThrow(NotFoundException);
      await expect(svc.bacaNik(ID, AKTOR)).rejects.toThrow(NotFoundException);
    });
    it('bacaNik: audit BACA_NIK ditulis dalam transaksi yang sama, NIK tidak ada di audit', async () => {
      const t = tx([[{ nik: '1271010101010001' }]], { ppdbPendaftar: { findFirst: async () => baris } });
      const { svc } = buat({ t, model: { ppdbPendaftar: { findFirst: async () => baris } } });
      const r = await svc.bacaNik(ID, AKTOR);
      expect(r.data).toEqual({ nik: '1271010101010001' });
      const audit = t.sql.find((s) => s.teks.includes('INSERT INTO schema_yayasan.audit_log'))!;
      expect(audit.teks).toContain("'BACA_NIK'");
      expect(audit.nilai).toEqual([AKTOR.id, ID, AKTOR.ip]);
      expect(JSON.stringify(audit)).not.toContain('1271010101010001');
    });
    it('bacaNik gagal tertutup: audit gagal ditulis = NIK tidak dikembalikan', async () => {
      const t = tx([[{ nik: '1271010101010001' }]]);
      t.obj.$executeRaw = (async (s: TemplateStringsArray) => {
        if (s.join('?').includes('audit_log')) throw new Error('audit gagal');
        return 1;
      }) as never;
      const { svc } = buat({ t, model: { ppdbPendaftar: { findFirst: async () => baris } } });
      await expect(svc.bacaNik(ID, AKTOR)).rejects.toThrow('audit gagal');
    });
    it('bacaNik: NIK tidak tersimpan = 404', async () => {
      const t = tx([[{ nik: null }]]);
      const { svc } = buat({ t, model: { ppdbPendaftar: { findFirst: async () => baris } } });
      await expect(svc.bacaNik(ID, AKTOR)).rejects.toThrow(/tidak tersimpan/);
    });
  });
});

describe('BerkasService', () => {
  const req = {} as Request;
  const OBJ = '33333333-3333-4333-8333-333333333333';
  const pendaftarRow = (o: Record<string, unknown> = {}) => ({
    status_pendaftaran: 'DAFTAR',
    berkas: [],
    periode: { status: 'DIBUKA', persyaratan: [{ jenis_berkas: 'KK', nama: 'KK', wajib: true }], unit_jenjang: { kode_jenjang: 'SMKTR' } },
    ...o,
  });

  function unggah(o: { p?: unknown; bidang?: Record<string, string>; lama?: unknown; kunci?: unknown[]; limiter?: PpdbRateLimiter; attachGagal?: boolean } = {}) {
    const dibuat: Record<string, unknown>[] = [];
    const diperbarui: Record<string, unknown>[] = [];
    let upload = 0;
    const attach: unknown[][] = [];
    const t = tx([o.kunci ?? [{ status_pendaftaran: 'DAFTAR' }]], {
      ppdbBerkas: {
        findUnique: async () => o.lama ?? null,
        create: async (a: { data: Record<string, unknown> }) => { dibuat.push(a.data); return { id: 'b-1', jenis_berkas: a.data.jenis_berkas, status_verifikasi: 'PENDING' }; },
        update: async (a: { data: Record<string, unknown> }) => { diperbarui.push(a.data); return { id: 'b-1', jenis_berkas: 'KK', status_verifikasi: 'PENDING' }; },
      },
    });
    const storage = {
      upload: async (_r: Request, jenjang: string, modul: string, opsi: { sebelumSimpan: (b: Record<string, string>) => Promise<void> | void }) => {
        await opsi.sebelumSimpan(o.bidang ?? { jenis_berkas: 'KK' });
        upload += 1;
        attach.push([jenjang, modul]);
        return { id: OBJ };
      },
      attachStorage: async (...a: unknown[]) => { if (o.attachGagal) throw new BadRequestException('Berkas tidak valid atau sudah dipakai'); attach.push(a.slice(1)); },
    };
    const prisma = prismaDengan(t, { ppdbPendaftar: { findUnique: async () => (o.p === undefined ? pendaftarRow() : o.p) } });
    return { svc: new BerkasService(prisma, tenant('SMKTR'), storage as never, o.limiter ?? new PpdbRateLimiter()), t, dibuat, diperbarui, uploads: () => upload, attach };
  }

  describe('unggah', () => {
    it('berhasil: jenjang periode dan modul "ppdb" ke storage, objek ditautkan ke pendaftar, baris ppdb_berkas dibuat PENDING', async () => {
      const { svc, dibuat, attach } = unggah();
      const r = await svc.unggah(req, ID, '1.1.1.1');
      expect(r.data).toEqual({ id: 'b-1', jenis_berkas: 'KK', status_verifikasi: 'PENDING' });
      expect(attach[0]).toEqual(['SMKTR', 'ppdb']);
      expect(attach[1]).toEqual([OBJ, 'ppdb', ID]);
      expect(dibuat[0]).toEqual({ id_ppdb_pendaftar: ID, id_storage_object: OBJ, jenis_berkas: 'KK' });
    });
    it('jenis_berkas dinormalkan ke huruf besar', async () => {
      const { svc, dibuat } = unggah({ bidang: { jenis_berkas: ' kk ' } });
      await svc.unggah(req, ID, undefined);
      expect(dibuat[0]!.jenis_berkas).toBe('KK');
    });
    it('pendaftar tidak ada: 404, tidak ada unggahan', async () => {
      const { svc, uploads } = unggah({ p: null });
      await expect(svc.unggah(req, ID, undefined)).rejects.toThrow(NotFoundException);
      expect(uploads()).toBe(0);
    });
    it.each(['DITERIMA', 'DITOLAK', 'DAFTAR_ULANG', 'MUNDUR'])('pendaftar %s: berkas dibekukan, 409 sebelum unggahan', async (st) => {
      const { svc, uploads } = unggah({ p: pendaftarRow({ status_pendaftaran: st }) });
      await expect(svc.unggah(req, ID, undefined)).rejects.toThrow(/sudah diputuskan/);
      expect(uploads()).toBe(0);
    });
    it('periode tidak DIBUKA: 409 sebelum unggahan', async () => {
      const p = pendaftarRow();
      (p.periode as { status: string }).status = 'DITUTUP';
      const { svc, uploads } = unggah({ p });
      await expect(svc.unggah(req, ID, undefined)).rejects.toThrow(/sudah ditutup/);
      expect(uploads()).toBe(0);
    });
    it('jenis_berkas tidak dikirim sebelum file: 400', async () => {
      await expect(unggah({ bidang: {} }).svc.unggah(req, ID, undefined)).rejects.toThrow(BadRequestException);
    });
    it('jenis_berkas yang tidak diminta periode: 422 (hook menolak sebelum byte pertama)', async () => {
      const { svc, dibuat } = unggah({ bidang: { jenis_berkas: 'IJAZAH' } });
      await expect(svc.unggah(req, ID, undefined)).rejects.toThrow(UnprocessableEntityException);
      expect(dibuat).toHaveLength(0);
    });
    it('berkas sejenis yang sudah VALID tidak bisa diganti: ditolak di hook, tanpa unggahan', async () => {
      const { svc, uploads } = unggah({ p: pendaftarRow({ berkas: [{ jenis_berkas: 'KK', status_verifikasi: 'VALID' }] }) });
      await expect(svc.unggah(req, ID, undefined)).rejects.toThrow(/sudah diverifikasi VALID/);
      expect(uploads()).toBe(0);
    });
    it('balapan: berkas menjadi VALID setelah unggahan = 409 di dalam transaksi (objek dibiarkan PENDING untuk GC)', async () => {
      const { svc, dibuat } = unggah({ lama: { id: 'b-0', id_storage_object: 'o-0', status_verifikasi: 'VALID' } });
      await expect(svc.unggah(req, ID, undefined)).rejects.toThrow(/sudah diverifikasi VALID/);
      expect(dibuat).toHaveLength(0);
    });
    it('balapan: status pendaftar berubah selama unggahan = 409, tidak menautkan', async () => {
      const { svc, attach } = unggah({ kunci: [{ status_pendaftaran: 'DITERIMA' }] });
      await expect(svc.unggah(req, ID, undefined)).rejects.toThrow(/sudah diputuskan/);
      expect(attach).toHaveLength(1); // hanya panggilan upload, tidak ada attachStorage
    });
    it('unggah ulang menggantikan berkas lama (PENDING/DITOLAK): baris dipakai ulang, objek lama ditandai ORPHANED untuk GC', async () => {
      const { svc, diperbarui, dibuat, t } = unggah({ lama: { id: 'b-0', id_storage_object: 'o-0', status_verifikasi: 'DITOLAK' } });
      await svc.unggah(req, ID, undefined);
      expect(dibuat).toHaveLength(0);
      expect(diperbarui[0]).toEqual({ id_storage_object: OBJ, status_verifikasi: 'PENDING', catatan_verifikasi: null, id_verifikator: null, verified_at: null });
      const orphan = t.sql.find((s) => s.teks.includes("SET status_berkas = 'ORPHANED'"))!;
      expect(orphan.nilai).toEqual(['o-0']);
    });
    it('menautkan gagal (objek tidak valid): galat diteruskan, tidak ada baris', async () => {
      const { svc, dibuat } = unggah({ attachGagal: true });
      await expect(svc.unggah(req, ID, undefined)).rejects.toThrow('Berkas tidak valid');
      expect(dibuat).toHaveLength(0);
    });
    it('dibatasi laju: 429 sebelum menyentuh database', async () => {
      const limiter = new PpdbRateLimiter();
      limiter.maks = 1;
      const { svc } = unggah({ limiter });
      await svc.unggah(req, ID, '5.5.5.5');
      await expect(svc.unggah(req, ID, '5.5.5.5')).rejects.toThrow(HttpException);
    });
  });

  describe('verifikasi', () => {
    function verif(o: { b?: unknown[]; } = {}) {
      const diubah: Record<string, unknown>[] = [];
      const statusPendaftar: Record<string, unknown>[] = [];
      const t = tx([o.b ?? [{ id_ppdb_pendaftar: ID, status_pendaftaran: 'DAFTAR' }]], {
        ppdbBerkas: { update: async (a: { data: Record<string, unknown> }) => { diubah.push(a.data); return { id: 'b-1', status_verifikasi: a.data.status_verifikasi, catatan_verifikasi: a.data.catatan_verifikasi }; } },
        ppdbPendaftar: { update: async (a: { data: Record<string, unknown> }) => { statusPendaftar.push(a.data); return {}; } },
      });
      return { svc: new BerkasService(prismaDengan(t), tenant('SMKTR'), {} as never, new PpdbRateLimiter()), t, diubah, statusPendaftar };
    }

    it('VALID: verifikator dari JWT, waktu terisi; verifikasi pertama menggeser pendaftar DAFTAR -> VERIFIKASI', async () => {
      const { svc, diubah, statusPendaftar } = verif();
      const r = await svc.verifikasi(ID, { status_verifikasi: 'VALID' }, AKTOR);
      expect(r.data.status_verifikasi).toBe('VALID');
      expect(diubah[0]).toMatchObject({ status_verifikasi: 'VALID', id_verifikator: AKTOR.id });
      expect(diubah[0]!.verified_at).toBeInstanceOf(Date);
      expect(statusPendaftar[0]).toEqual({ status_pendaftaran: 'VERIFIKASI' });
    });
    it('pendaftar sudah VERIFIKASI: status pendaftar tidak ditulis ulang', async () => {
      const { svc, statusPendaftar } = verif({ b: [{ id_ppdb_pendaftar: ID, status_pendaftaran: 'VERIFIKASI' }] });
      await svc.verifikasi(ID, { status_verifikasi: 'VALID' }, AKTOR);
      expect(statusPendaftar).toHaveLength(0);
    });
    it('DITOLAK tanpa catatan: 422, tanpa menyentuh database', async () => {
      const { svc, t } = verif();
      await expect(svc.verifikasi(ID, { status_verifikasi: 'DITOLAK' }, AKTOR)).rejects.toThrow(UnprocessableEntityException);
      expect(t.sql).toHaveLength(0);
    });
    it('DITOLAK dengan catatan tersimpan', async () => {
      const { svc, diubah } = verif();
      await svc.verifikasi(ID, { status_verifikasi: 'DITOLAK', catatan_verifikasi: 'Foto buram' }, AKTOR);
      expect(diubah[0]).toMatchObject({ status_verifikasi: 'DITOLAK', catatan_verifikasi: 'Foto buram' });
    });
    it('PENDING (batalkan verifikasi) mengosongkan verifikator dan waktu', async () => {
      const { svc, diubah } = verif();
      await svc.verifikasi(ID, { status_verifikasi: 'PENDING' }, AKTOR);
      expect(diubah[0]).toMatchObject({ status_verifikasi: 'PENDING', id_verifikator: null, verified_at: null });
    });
    it('berkas jenjang lain atau tidak ada: 404 (kunci pendaftar disaring jenjang)', async () => {
      const { svc, t } = verif({ b: [] });
      await expect(svc.verifikasi(ID, { status_verifikasi: 'VALID' }, AKTOR)).rejects.toThrow(NotFoundException);
      expect(t.sql[0]!.teks).toContain('FOR UPDATE OF pd');
      expect(t.sql[0]!.nilai).toContain('SMKTR');
    });
    it.each(['DITERIMA', 'DITOLAK', 'DAFTAR_ULANG', 'MUNDUR'])('pendaftar %s: berkas tidak bisa diverifikasi lagi', async (st) => {
      const { svc } = verif({ b: [{ id_ppdb_pendaftar: ID, status_pendaftaran: st }] });
      await expect(svc.verifikasi(ID, { status_verifikasi: 'VALID' }, AKTOR)).rejects.toThrow(ConflictException);
    });
  });
});
