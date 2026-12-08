import { BadRequestException, ConflictException, ForbiddenException, HttpException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SimpanK13Dto, SimpanSumatifDto } from './penilaian.dto';
import { PenilaianService, bangunKolomK13, kunciSumatif } from './penilaian.service';

// Tabel palsu di test: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const user = (role: Role, sub = 'u-guru') => ({ sub, jenjang: ['SMP'] as Jenjang[], roles: [{ role, jenjang: 'SMP' as Jenjang }] });
const aktor = { id: 'u-guru', roles: ['GURU'] };

const pengampu = (kurikulum = 'kur-merdeka') => ({
  id: 'pm-1', id_semester: 'sem', id_rombel: 'r-1', id_mata_pelajaran: 'm-1',
  guru: { id_user: 'u-guru' },
  mata_pelajaran: { nama_mapel: 'Matematika', untuk_agama: null },
  rombel: { nama_rombel: '7A', id_kurikulum: kurikulum, kelas: { tingkat: '7' }, wali_kelas: { id_user: 'u-wali' } },
});
const tp = [
  { id: 'tp-2', kode_tp: 'TP2', deskripsi_tp: 'Dua', urutan: 2, id_lingkup_materi: 'lm-1', lingkup_materi: { nama_lingkup_materi: 'LM1', urutan: 1 } },
  { id: 'tp-1', kode_tp: 'TP1', deskripsi_tp: 'Satu', urutan: 1, id_lingkup_materi: 'lm-1', lingkup_materi: { nama_lingkup_materi: 'LM1', urutan: 1 } },
];
const anggota = [
  { id_siswa: 's-1', nomor_urut: 1, siswa: { nis: '001', nama_lengkap: 'Andi' } },
  { id_siswa: 's-2', nomor_urut: 2, siswa: { nis: '002', nama_lengkap: 'Budi' } },
];

/** TenantPrisma palsu. `tersimpan` = hasil SELECT ... FOR UPDATE; `sql` mencatat kueri mentah yang dijalankan. */
function tenant(opsi: { tabel?: Baris; tersimpan?: Baris[]; kurikulum?: string; masuk?: (isi: Baris[]) => Baris[] } = {}, sql: string[] = []) {
  const tx: Baris = {
    pengampuMapel: { findUnique: async () => pengampu() },
    tujuanPembelajaran: { findMany: async () => tp },
    penempatanSiswa: { findMany: async () => anggota },
    penilaianSumatif: { findMany: async () => [] },
    penilaianFormatif: { findMany: async () => [] },
    penilaianK13: { findMany: async () => [] },
    raporIntrakurikuler: { findMany: async () => [] },
    $executeRaw: async (s: string[]) => { sql.push(s.join('?')); return 1; },
    $queryRaw: async (s: string[], ...v: unknown[]) => {
      const q = s.join('?');
      sql.push(q);
      if (q.includes('FOR UPDATE')) return opsi.tersimpan ?? [];
      if (q.includes('FROM konfigurasi_bobot_nilai')) return [{ kkm: '75', bobot_tambahan: { HARIAN: 2, PTS: 1, PAS: 1, PRAKTIK: 1 } }];
      const isi = JSON.parse(String(v.find((x) => typeof x === 'string' && x.startsWith('[')) ?? '[]')) as Baris[];
      if (q.includes('UPDATE penilaian_k13')) return isi.map((x) => ({ id_siswa: 's-1', aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: 1, nilai: x.nilai, versi: 2 }));
      if (q.includes('INSERT INTO penilaian_k13')) return (opsi.masuk ?? ((r) => r))(isi).map((x) => ({ id_siswa: x.id_siswa, aspek: x.aspek, jenis: x.jenis, urutan: x.urutan, nilai: x.nilai, versi: 1 }));
      if (q.includes('UPDATE penilaian_formatif')) return isi.map((x) => ({ id_siswa: 's-1', nilai: x.nilai, versi: 2 }));
      if (q.startsWith('\n          UPDATE')) return isi.map((x) => ({ id_siswa: 's-1', jenis_sumatif: 'SLM', id_tujuan_pembelajaran: 'tp-1', nilai: x.nilai, versi: 2 }));
      if (q.includes('INSERT INTO')) return (opsi.masuk ?? ((r) => r))(isi).map((x) => ({ id_siswa: x.id_siswa, jenis_sumatif: x.jenis ?? 'SLM', id_tujuan_pembelajaran: x.id_tp ?? null, nilai: x.nilai, versi: 1 }));
      return [];
    },
    ...opsi.tabel,
  };
  const jenis = opsi.kurikulum ?? 'MERDEKA';
  return {
    jenjang: 'SMP' as Jenjang, db: tx,
    yayasan: { kurikulum: { findUnique: async () => ({ jenis_penilaian: jenis }) } },
    transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx),
  };
}

describe('kunciSumatif', () => {
  it('SLM memakai TP, STS/SAS memakai jenisnya', () => {
    expect(kunciSumatif('SLM', 'tp-1')).toBe('SLM:tp-1');
    expect(kunciSumatif('SAS', null)).toBe('SAS');
  });
});

describe('PenilaianService.gridSumatif', () => {
  it('kolom SLM per TP urut LM lalu TP, lalu STS dan SAS; sel kosong bila belum diisi; baris terkunci ditandai', async () => {
    const svc = new PenilaianService(tenant({
      tabel: {
        penilaianSumatif: { findMany: async () => [
          { id_siswa: 's-1', jenis_sumatif: 'SLM', id_tujuan_pembelajaran: 'tp-1', nilai: 88.5, versi: 3 },
          { id_siswa: 's-1', jenis_sumatif: 'SLM', id_tujuan_pembelajaran: 'tp-1', nilai: 10, versi: 1 },
          { id_siswa: 's-2', jenis_sumatif: 'SAS', id_tujuan_pembelajaran: null, nilai: 90, versi: 1 },
        ] },
        raporIntrakurikuler: { findMany: async () => [{ id_siswa: 's-2' }] },
      },
    }) as never);
    const g = await svc.gridSumatif({ id_pengampu: 'pm-1' }, user('GURU'));
    expect(g.kolom.map((k) => k.kunci)).toEqual(['SLM:tp-1', 'SLM:tp-2', 'STS', 'SAS']);
    expect(g.baris[0]!.sel['SLM:tp-1']).toEqual({ nilai: 88.5, versi: 3 }); // baris pertama (TES) menang
    expect(g.baris[0]!.sel.SAS).toEqual({ nilai: null, versi: null });
    expect(g.baris[1]!.sel.SAS).toEqual({ nilai: 90, versi: 1 });
    expect(g.baris.map((b) => b.terkunci)).toEqual([false, true]);
  });

  it('rombel K13: kolom dan baris kosong, jenis_kurikulum K13', async () => {
    const svc = new PenilaianService(tenant({ kurikulum: 'K13' }) as never);
    const g = await svc.gridSumatif({ id_pengampu: 'pm-1' }, user('GURU'));
    expect(g.pengampu.jenis_kurikulum).toBe('K13');
    expect(g.kolom).toEqual([]);
  });

  it('guru lain = 403; wali kelas rombel dan kepala sekolah boleh membaca', async () => {
    const svc = new PenilaianService(tenant() as never);
    await expect(svc.gridSumatif({ id_pengampu: 'pm-1' }, user('GURU', 'u-lain'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.gridSumatif({ id_pengampu: 'pm-1' }, user('WALI_KELAS', 'u-wali'))).resolves.toBeDefined();
    await expect(svc.gridSumatif({ id_pengampu: 'pm-1' }, user('KEPALA_SEKOLAH', 'u-ks'))).resolves.toBeDefined();
  });
});

describe('PenilaianService.simpanSumatif', () => {
  const item = (o: Baris = {}) => ({ id_siswa: 's-1', jenis_sumatif: 'SLM' as const, id_tujuan_pembelajaran: 'tp-1', nilai: 80, versi: null, ...o });

  it('sel baru = INSERT, sel lama dengan versi cocok = UPDATE, nilai null = DELETE', async () => {
    const sql: string[] = [];
    const svc = new PenilaianService(tenant({
      tersimpan: [
        { id: 'n-1', id_siswa: 's-1', jenis_sumatif: 'SLM', id_tujuan_pembelajaran: 'tp-1', versi: 1 },
        { id: 'n-2', id_siswa: 's-2', jenis_sumatif: 'SAS', id_tujuan_pembelajaran: null, versi: 4 },
      ],
    }, sql) as never);
    const r = await svc.simpanSumatif({ id_pengampu: 'pm-1' }, {
      items: [
        item({ nilai: 85, versi: 1 }),
        item({ id_siswa: 's-2', jenis_sumatif: 'SAS', id_tujuan_pembelajaran: null, nilai: null, versi: 4 }),
        item({ id_siswa: 's-2', id_tujuan_pembelajaran: 'tp-2', nilai: 70 }),
      ],
    }, user('GURU'), aktor);
    expect(r.data).toMatchObject({ disimpan: 2, dihapus: 1 });
    expect(r.data.sel).toEqual(expect.arrayContaining([
      { id_siswa: 's-2', kunci: 'SAS', nilai: null, versi: null },
      { id_siswa: 's-2', kunci: 'SLM:tp-2', nilai: 70, versi: 1 },
    ]));
    expect(sql.some((q) => q.includes('UPDATE penilaian_sumatif'))).toBe(true);
    expect(sql.some((q) => q.includes('DELETE FROM penilaian_sumatif'))).toBe(true);
    expect(sql.some((q) => q.includes('INSERT INTO penilaian_sumatif'))).toBe(true);
  });

  it('versi usang = 409 dengan errors per sel, dan tidak ada yang ditulis', async () => {
    const sql: string[] = [];
    const svc = new PenilaianService(tenant({ tersimpan: [{ id: 'n-1', id_siswa: 's-1', jenis_sumatif: 'SLM', id_tujuan_pembelajaran: 'tp-1', versi: 3 }] }, sql) as never);
    const p = svc.simpanSumatif({ id_pengampu: 'pm-1' }, { items: [item({ versi: 2 }), item({ id_siswa: 's-2', versi: 5 })] }, user('GURU'), aktor);
    await expect(p).rejects.toBeInstanceOf(ConflictException);
    const e = (await p.catch((x: ConflictException) => x.getResponse())) as Baris;
    expect(e.errors).toEqual([
      { field: 'nilai[s-1][SLM:tp-1]', message: 'Nilai sudah diubah pengguna lain' },
      { field: 'nilai[s-2][SLM:tp-1]', message: 'Nilai sudah dihapus pengguna lain' },
    ]);
    expect(sql.some((q) => /UPDATE|INSERT|DELETE/.test(q) && !q.includes('FOR UPDATE'))).toBe(false);
  });

  it('sel baru yang keduluan sesi lain (INSERT tidak kembali) = 409', async () => {
    const svc = new PenilaianService(tenant({ masuk: () => [] }) as never);
    await expect(svc.simpanSumatif({ id_pengampu: 'pm-1' }, { items: [item()] }, user('GURU'), aktor)).rejects.toBeInstanceOf(ConflictException);
  });

  it('bukan pengampu = 403; admin jenjang boleh menulis', async () => {
    const svc = new PenilaianService(tenant() as never);
    await expect(svc.simpanSumatif({ id_pengampu: 'pm-1' }, { items: [item()] }, user('WALI_KELAS', 'u-wali'), aktor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.simpanSumatif({ id_pengampu: 'pm-1' }, { items: [item()] }, user('ADMIN_JENJANG', 'u-admin'), aktor)).resolves.toBeDefined();
  });

  it('SLM tanpa TP, SAS dengan TP, dan sel ganda = 400', async () => {
    const svc = new PenilaianService(tenant() as never);
    await expect(svc.simpanSumatif({ id_pengampu: 'pm-1' }, { items: [item({ id_tujuan_pembelajaran: null })] }, user('GURU'), aktor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.simpanSumatif({ id_pengampu: 'pm-1' }, { items: [item({ jenis_sumatif: 'SAS' })] }, user('GURU'), aktor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.simpanSumatif({ id_pengampu: 'pm-1' }, { items: [item(), item()] }, user('GURU'), aktor)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('TP asing, siswa bukan anggota, dan rombel K13 = 422; rapor terkunci = 423', async () => {
    await expect(new PenilaianService(tenant() as never).simpanSumatif({ id_pengampu: 'pm-1' }, { items: [item({ id_tujuan_pembelajaran: 'tp-x' })] }, user('GURU'), aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(new PenilaianService(tenant() as never).simpanSumatif({ id_pengampu: 'pm-1' }, { items: [item({ id_siswa: 's-9' })] }, user('GURU'), aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(new PenilaianService(tenant({ kurikulum: 'K13' }) as never).simpanSumatif({ id_pengampu: 'pm-1' }, { items: [item()] }, user('GURU'), aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    const terkunci = new PenilaianService(tenant({ tabel: { raporIntrakurikuler: { findMany: async () => [{ id_siswa: 's-1' }] } } }) as never);
    const e = await terkunci.simpanSumatif({ id_pengampu: 'pm-1' }, { items: [item()] }, user('GURU'), aktor).catch((x: HttpException) => x);
    expect((e as HttpException).getStatus()).toBe(423);
  });

  it('BUG-114: simpan sumatif, formatif, dan hapus periode pada semester lampau ditolak 423', async () => {
    const semLampau = {
      semester: {
        findFirst: async () => ({ id: 'sem-aktif', tgl_mulai: new Date('2027-01-04') }),
        findUnique: async () => ({ tgl_mulai: new Date('2026-07-13') }),
      },
      periodeInputNilai: {
        findUnique: async () => ({ id: 'per-1', id_semester: 'sem' }),
        delete: async () => ({ id: 'per-1' }),
      },
    };
    const svc = new PenilaianService(tenant({ tabel: semLampau }) as never);
    const eSum = await svc.simpanSumatif({ id_pengampu: 'pm-1' }, { items: [item()] }, user('GURU'), aktor).catch((x: HttpException) => x);
    expect((eSum as HttpException).getStatus()).toBe(423);
    const eFor = await svc.simpanFormatif({ id_pengampu: 'pm-1', id_tp: 'tp-1' }, { items: [{ id_siswa: 's-1', nilai: 80, versi: null }] }, user('GURU'), aktor).catch((x: HttpException) => x);
    expect((eFor as HttpException).getStatus()).toBe(423);
    const ePer = await svc.hapusPeriode('per-1', aktor).catch((x: HttpException) => x);
    expect((ePer as HttpException).getStatus()).toBe(423);
  });

  it('BUG-117 (K-13): alasan_override diteruskan ke app.alasan_override_periode di transaksi', async () => {
    const sql: string[] = [];
    const svc = new PenilaianService(tenant({}, sql) as never);
    await svc.simpanSumatif(
      { id_pengampu: 'pm-1' },
      { items: [item()], alasan_override: 'Koreksi salah ketik atas izin Wakasek' },
      user('ADMIN_JENJANG', 'u-admin'),
      { id: 'u-admin', roles: ['ADMIN_JENJANG'] },
    );
    expect(sql.some((q) => q.includes("set_config('app.alasan_override_periode'"))).toBe(true);
  });
});

describe('PenilaianService.simpanFormatif', () => {
  it('id_tp wajib', async () => {
    const svc = new PenilaianService(tenant() as never);
    await expect(svc.simpanFormatif({ id_pengampu: 'pm-1' }, { items: [{ id_siswa: 's-1', nilai: 80, versi: null }] }, user('GURU'), aktor))
      .rejects.toBeInstanceOf(BadRequestException);
  });

  it('sel baru disimpan dengan kunci = id_tp', async () => {
    const svc = new PenilaianService(tenant() as never);
    const r = await svc.simpanFormatif({ id_pengampu: 'pm-1', id_tp: 'tp-1' }, { items: [{ id_siswa: 's-1', nilai: 77.5, versi: null, teknik_penilaian: 'KUIS' }] }, user('GURU'), aktor);
    expect(r.data.sel).toEqual([{ id_siswa: 's-1', kunci: 'tp-1', nilai: 77.5, versi: 1 }]);
  });

  it('sel lama yang dikirim dengan teknik_penilaian ikut memperbarui kolom teknik_penilaian', async () => {
    const sql: string[] = [];
    const svc = new PenilaianService(tenant({ tersimpan: [{ id: 'f-1', id_siswa: 's-1', versi: 1 }] }, sql) as never);
    const r = await svc.simpanFormatif(
      { id_pengampu: 'pm-1', id_tp: 'tp-1' },
      { items: [{ id_siswa: 's-1', nilai: 80, versi: 1, teknik_penilaian: 'OBSERVASI' }] },
      user('GURU'),
      aktor,
    );
    expect(r.data.disimpan).toBe(1);
    expect(r.data.sel).toEqual([{ id_siswa: 's-1', kunci: 'tp-1', nilai: 80, versi: 2 }]);
    expect(sql.some((q) => q.includes('UPDATE penilaian_formatif') && q.includes('teknik_penilaian = CASE WHEN x.ubah_teknik'))).toBe(true);
  });
});

describe('SimpanSumatifDto', () => {
  const cek = async (nilai: unknown) => validate(plainToInstance(SimpanSumatifDto, {
    items: [{ id_siswa: '6f1c5b0e-1b1a-4a8e-9a43-0c5f3b2e7d11', jenis_sumatif: 'SAS', id_tujuan_pembelajaran: null, nilai, versi: null }],
  }));

  it('menolak nilai di luar 0-100, lebih dari dua desimal, dan bukan angka; menerima null (hapus)', async () => {
    expect(await cek(101)).not.toHaveLength(0);
    expect(await cek(-1)).not.toHaveLength(0);
    expect(await cek(80.555)).not.toHaveLength(0);
    expect(await cek('abc')).not.toHaveLength(0);
    expect(await cek(87.5)).toHaveLength(0);
    expect(await cek(null)).toHaveLength(0);
  });
});

describe('bangunKolomK13', () => {
  it('menyediakan kolom standar (PH 1-3, PTS, PAS, Praktik, Produk, Proyek, Portofolio) dan memperluas urutan terisi', () => {
    const dasar = bangunKolomK13([]);
    expect(dasar.map((k) => k.kunci)).toEqual([
      'PENGETAHUAN:HARIAN:1', 'PENGETAHUAN:HARIAN:2', 'PENGETAHUAN:HARIAN:3', 'PENGETAHUAN:PTS:1', 'PENGETAHUAN:PAS:1',
      'KETERAMPILAN:PRAKTIK:1', 'KETERAMPILAN:PRODUK:1', 'KETERAMPILAN:PROYEK:1', 'KETERAMPILAN:PORTOFOLIO:1',
    ]);
    const ekstra = bangunKolomK13([{ aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: 4 }, { aspek: 'KETERAMPILAN', jenis: 'PRAKTIK', urutan: 2 }]);
    expect(ekstra.some((k) => k.kunci === 'PENGETAHUAN:HARIAN:4')).toBe(true);
    expect(ekstra.some((k) => k.kunci === 'KETERAMPILAN:PRAKTIK:2')).toBe(true);
  });
});

describe('PenilaianService K13 (gridK13 & simpanK13)', () => {
  const itemK13 = (o: Baris = {}) => ({
    id_siswa: 's-1', aspek: 'PENGETAHUAN' as const, jenis: 'HARIAN' as const, urutan: 1, nilai: 85, versi: null, ...o,
  });

  it('gridK13 rombel Merdeka mengembalikan kolom/baris kosong; rombel K13 memuat kolom, sel, bobot, dan terkunci', async () => {
    const svcMerdeka = new PenilaianService(tenant({ kurikulum: 'MERDEKA' }) as never);
    const gm = await svcMerdeka.gridK13({ id_pengampu: 'pm-1' }, user('GURU'));
    expect(gm.kolom).toEqual([]);
    expect(gm.bobot).toBeNull();

    const svcK13 = new PenilaianService(tenant({
      kurikulum: 'K13',
      tabel: {
        penilaianK13: {
          findMany: async () => [
            { id_siswa: 's-1', aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: 1, nilai: 88, versi: 2 },
            { id_siswa: 's-2', aspek: 'KETERAMPILAN', jenis: 'PRAKTIK', urutan: 1, nilai: 91, versi: 1 },
          ],
        },
        raporIntrakurikuler: { findMany: async () => [{ id_siswa: 's-2' }] },
      },
    }) as never);
    const gk = await svcK13.gridK13({ id_pengampu: 'pm-1' }, user('GURU'));
    expect(gk.pengampu.jenis_kurikulum).toBe('K13');
    expect(gk.bobot?.kkm).toBe(75);
    expect(gk.baris[0]!.sel['PENGETAHUAN:HARIAN:1']).toEqual({ nilai: 88, versi: 2 });
    expect(gk.baris[1]!.sel['KETERAMPILAN:PRAKTIK:1']).toEqual({ nilai: 91, versi: 1 });
    expect(gk.baris.map((b) => b.terkunci)).toEqual([false, true]);
  });

  it('simpanK13 menjalankan INSERT/UPDATE/DELETE, menolak aspek-jenis salah (400), Merdeka (422), dan versi usang (409)', async () => {
    const sql: string[] = [];
    const svc = new PenilaianService(tenant({
      kurikulum: 'K13',
      tersimpan: [
        { id: 'k-1', id_siswa: 's-1', aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: 1, versi: 1 },
        { id: 'k-2', id_siswa: 's-2', aspek: 'KETERAMPILAN', jenis: 'PRAKTIK', urutan: 1, versi: 3 },
      ],
    }, sql) as never);

    const r = await svc.simpanK13({ id_pengampu: 'pm-1' }, {
      items: [
        itemK13({ nilai: 90, versi: 1 }),
        itemK13({ id_siswa: 's-2', aspek: 'KETERAMPILAN', jenis: 'PRAKTIK', urutan: 1, nilai: null, versi: 3 }),
        itemK13({ id_siswa: 's-2', aspek: 'PENGETAHUAN', jenis: 'PAS', urutan: 1, nilai: 82 }),
      ],
    }, user('GURU'), aktor);
    expect(r.data).toMatchObject({ disimpan: 2, dihapus: 1 });
    expect(sql.some((q) => q.includes('UPDATE penilaian_k13'))).toBe(true);
    expect(sql.some((q) => q.includes('DELETE FROM penilaian_k13'))).toBe(true);
    expect(sql.some((q) => q.includes('INSERT INTO penilaian_k13'))).toBe(true);

    // Pasangan aspek dan jenis tidak cocok -> 400
    await expect(svc.simpanK13({ id_pengampu: 'pm-1' }, {
      items: [itemK13({ aspek: 'PENGETAHUAN', jenis: 'PRAKTIK' })],
    }, user('GURU'), aktor)).rejects.toBeInstanceOf(BadRequestException);

    // Rombel Merdeka ditolak 422
    const svcMerdeka = new PenilaianService(tenant({ kurikulum: 'MERDEKA' }) as never);
    await expect(svcMerdeka.simpanK13({ id_pengampu: 'pm-1' }, { items: [itemK13()] }, user('GURU'), aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);

    // Versi usang -> 409
    const svcKonflik = new PenilaianService(tenant({
      kurikulum: 'K13',
      tersimpan: [{ id: 'k-1', id_siswa: 's-1', aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: 1, versi: 5 }],
    }) as never);
    await expect(svcKonflik.simpanK13({ id_pengampu: 'pm-1' }, { items: [itemK13({ versi: 2 })] }, user('GURU'), aktor))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('SimpanK13Dto memvalidasi urutan 1..20 dan nilai 0..100 atau null', async () => {
    const valid = plainToInstance(SimpanK13Dto, {
      items: [{ id_siswa: '6f1c5b0e-1b1a-4a8e-9a43-0c5f3b2e7d11', aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: 3, nilai: 88.5, versi: null }],
    });
    expect(await validate(valid)).toHaveLength(0);

    const invalid = plainToInstance(SimpanK13Dto, {
      items: [{ id_siswa: '6f1c5b0e-1b1a-4a8e-9a43-0c5f3b2e7d11', aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: 21, nilai: 88.5, versi: null }],
    });
    expect(await validate(invalid)).not.toHaveLength(0);
  });
});

describe('Paket 2 — FITUR-02 ubahPeriode & FITUR-03 hapusKolom (AUD-03/08/14)', () => {
  it('AUD-08: bangunKolomK13 mendukung urutan non-contiguous (PH5 tanpa PH4 tidak memunculkan PH4)', () => {
    const kolom = bangunKolomK13([{ aspek: 'PENGETAHUAN', jenis: 'HARIAN', urutan: 5 }]);
    const ph = kolom.filter((k) => k.aspek === 'PENGETAHUAN' && k.jenis === 'HARIAN').map((k) => k.urutan);
    expect(ph).toEqual([1, 2, 3, 5]);
  });

  it('FITUR-02: ubahPeriode menolak body kosong (400), selesai<=mulai (400), dan mendukung id_rombel null vs undefined', async () => {
    const lama = {
      id: 'p-1', id_semester: 'sem-1', id_rombel: 'ro-1', jenis: 'HARIAN',
      mulai: new Date('2026-10-01T00:00:00Z'), selesai: new Date('2026-10-15T00:00:00Z'), created_at: new Date(),
    };
    let terakhirUpdate: Baris = {};
    const svc = new PenilaianService(tenant({
      tabel: {
        periodeInputNilai: {
          findUnique: async () => lama,
          update: async (a: Baris) => {
            terakhirUpdate = a.data;
            return { ...lama, ...a.data, rombel: a.data.id_rombel === null ? null : { nama_rombel: '7-A' } };
          },
        },
        semester: { findFirst: async () => ({ id: 'sem-1', tgl_mulai: new Date('2026-07-01') }), findUnique: async () => ({ id: 'sem-1', tgl_mulai: new Date('2026-07-01') }) },
      },
    }) as never);

    await expect(svc.ubahPeriode('p-1', {}, aktor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.ubahPeriode('p-1', { mulai: '2026-10-20T00:00:00Z', selesai: '2026-10-10T00:00:00Z' }, aktor))
      .rejects.toBeInstanceOf(BadRequestException);

    const res = await svc.ubahPeriode('p-1', { id_rombel: null, selesai: '2026-10-30T00:00:00Z' }, aktor);
    expect(terakhirUpdate.id_rombel).toBeNull();
    expect(res.data.id_rombel).toBeNull();
    expect(res.data.nama_rombel).toBeNull();
  });

  it('FITUR-03 + AUD-03: hapusKolomSumatif melindungi siswa terkunci & DIAJUKAN, dan melempar 423 jika seluruhnya terlindungi', async () => {
    const deletedIds: unknown[] = [];
    const buatSvc = (lockedIds: string[], diajukanIds: string[]) => {
      const tx: Baris = {
        $executeRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
          if (s.join('').includes('DELETE FROM penilaian_sumatif')) deletedIds.push(...v);
          return 1;
        },
        $queryRaw: async (s: TemplateStringsArray) => {
          const q = s.join('?');
          if (q.includes('fn_semester_lampau')) return [{ lampau: false }];
          if (q.includes('FROM penilaian_sumatif')) {
            return [
              { id: 'ps-1', id_siswa: 's-draft' },
              { id: 'ps-2', id_siswa: 's-diajukan' },
              { id: 'ps-3', id_siswa: 's-locked' },
            ];
          }
          if (q.includes('FROM rapor_intrakurikuler')) return lockedIds.map((id_siswa) => ({ id_siswa }));
          if (q.includes('FROM rapor_catatan')) return diajukanIds.map((id_siswa) => ({ id_siswa }));
          return [];
        },
        pengampuMapel: {
          findUnique: async () => ({
            id: 'pm-1', id_semester: 'sem-1', id_rombel: 'ro-1', id_mata_pelajaran: 'm-1',
            guru: { id_user: 'u-guru' },
            mata_pelajaran: { nama_mapel: 'MTK', untuk_agama: null },
            rombel: { nama_rombel: '7-A', id_kurikulum: 'kur-1', kelas: { tingkat: '7', fase: 'D', program_keahlian: null }, wali_kelas: { id_user: 'u-wali' } },
          }),
        },
      };
      return new PenilaianService({
        jenjang: 'SMP',
        db: tx,
        yayasan: { kurikulum: { findUnique: async () => ({ jenis_penilaian: 'MERDEKA' }) } },
        transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx),
      } as never);
    };

    const parsial = buatSvc(['s-locked'], ['s-diajukan']);
    const r = await parsial.hapusKolomSumatif({ id_pengampu: 'pm-1', jenis_sumatif: 'STS' }, user('GURU'), aktor);
    expect(r.data).toEqual({ terhapus: 1, dilewati_terkunci: 2 });
    expect(deletedIds[0]).toEqual(['ps-1']);

    const semuaKunci = buatSvc(['s-locked', 's-draft'], ['s-diajukan']);
    const err = await semuaKunci.hapusKolomSumatif({ id_pengampu: 'pm-1', jenis_sumatif: 'STS' }, user('GURU'), aktor).catch((e) => e);
    expect(err.getStatus()).toBe(423);
  });
});
