import { ConflictException, ForbiddenException, HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { RaporService, statusPdf } from './rapor.service';

const user = (role: Role, sub: string) => ({ sub, jenjang: ['SMP'] as Jenjang[], roles: [{ role, jenjang: 'SMP' as Jenjang }] });
const aktor = { id: 'u', roles: ['WALI_KELAS'] };
const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';
const S3 = '33333333-3333-4333-8333-333333333333';
const SEM = '99999999-9999-4999-8999-999999999999';

class PrismaClientKnownRequestError extends Error {
  constructor(message: string, readonly code: string, readonly meta?: { code?: string; message?: string }) {
    super(message);
    this.name = 'PrismaClientKnownRequestError';
  }
}
const galatBt = (kode: string, pesan: string) => new PrismaClientKnownRequestError('Raw query failed', 'P2010', { code: kode, message: pesan });

interface Opsi {
  rombel?: { id_wali_kelas: string | null; wali_kelas: { id_user: string } | null } | null;
  catatan?: { status_rapor: string } | null;
  baris?: unknown[][];
  galat?: (idx: number, teks: string) => Error | null;
  pengampu?: { id: string }[];
}

/** Tenant tiruan: transaksi dan db memakai objek yang sama; setiap $queryRaw dicatat dan dijawab dari antrean `baris`. */
function buat(o: Opsi = {}) {
  const sql: string[] = [];
  const upserts: Record<string, unknown>[] = [];
  const sisipan: string[] = [];
  const updates: Record<string, unknown>[] = [];
  const antrean = [...(o.baris ?? [])];
  const tx = {
    $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
      const teks = `${s.join('?').replace(/\s+/g, ' ').trim()}|${v.join(',')}`;
      sql.push(teks);
      const g = o.galat?.(sql.length - 1, teks);
      if (g) throw g;
      return antrean.shift() ?? [];
    },
    pengampuMapel: {
      findMany: async () => o.pengampu ?? [],
      findUnique: async () => ({ guru: { id_user: 'u-guru' } }),
      findFirst: async () => null,
    },
    rombel: { findUnique: async () => (o.rombel === undefined ? { id_wali_kelas: 'g-1', wali_kelas: { id_user: 'u-wali' } } : o.rombel) },
    raporCatatan: {
      findUnique: async () => o.catatan ?? null,
      update: async (a: Record<string, unknown>) => { upserts.push(a); return { id_siswa: S1, id_semester: SEM, status_rapor: 'DRAFT' }; },
    },
    raporSikapK13: {
      findUnique: async () => null,
    },
    semester: {
      findFirst: async () => ({ id: SEM, tgl_mulai: new Date('2026-07-13') }),
      findUnique: async () => ({ id: SEM, tgl_mulai: new Date('2026-07-13') }),
    },
    $executeRaw: async (q: TemplateStringsArray, ...v: unknown[]) => { sisipan.push(`${q.join('?').replace(/\s+/g, ' ').trim()}|${v.join(',')}`); return 1; },
    raporIntrakurikuler: {
      update: async (a: Record<string, unknown>) => { updates.push(a); return { id: 'r-1', deskripsi_capaian_custom: 'Custom', deskripsi_capaian_otomatis: 'Otomatis' }; },
    },
    raporDetailK13: {
      update: async (a: Record<string, unknown>) => {
        updates.push(a);
        const d = a.data as { deskripsi_pengetahuan_custom?: string | null; deskripsi_keterampilan_custom?: string | null };
        return {
          deskripsi_pengetahuan: 'Auto P',
          deskripsi_pengetahuan_custom: d.deskripsi_pengetahuan_custom ?? null,
          deskripsi_keterampilan: 'Auto K',
          deskripsi_keterampilan_custom: d.deskripsi_keterampilan_custom ?? null,
        };
      },
    },
  };
  const tenant = { jenjang: 'SMP' as Jenjang, db: tx, transaksi: async (_a: unknown, fn: (t: typeof tx) => Promise<unknown>) => fn(tx) };
  return { svc: new RaporService(tenant as never), sql, upserts, updates, sisipan };
}

describe('statusPdf', () => {
  it('BELUM sebelum disetujui; DIPROSES bila disetujui tanpa PDF; SIAP bila PDF terlampir', () => {
    expect(statusPdf('DRAFT', false)).toBe('BELUM');
    expect(statusPdf('DIAJUKAN', true)).toBe('BELUM');
    expect(statusPdf('DISETUJUI', false)).toBe('DIPROSES');
    expect(statusPdf('DISETUJUI', true)).toBe('SIAP');
  });
});

describe('RaporService.ajukan dan kembalikan', () => {
  it('memanggil sp_ajukan_rapor per siswa; satu siswa gagal (BT422) tidak membatalkan yang lain', async () => {
    const { svc, sql } = buat({ galat: (_i, t) => (t.includes(S2) ? galatBt('BT422', 'Nilai rapor belum lengkap (2 dari 14 mapel kosong)') : null) });
    const r = await svc.ajukan({ id_siswa: [S1, S2, S3], id_semester: SEM }, aktor);
    expect(sql).toHaveLength(3);
    expect(sql[0]).toContain('sp_ajukan_rapor');
    expect(r.data).toEqual({
      berhasil: 2,
      gagal: 1,
      hasil: [
        { id_siswa: S1, berhasil: true, pesan: null, status: null },
        { id_siswa: S2, berhasil: false, pesan: 'Nilai rapor belum lengkap (2 dari 14 mapel kosong)', status: 422 },
        { id_siswa: S3, berhasil: true, pesan: null, status: null },
      ],
    });
  });

  it('id ganda diproses sekali; BT403 dan BT409 dilaporkan per siswa', async () => {
    const { svc, sql } = buat({ galat: () => galatBt('BT403', 'Anda bukan wali kelas rombel siswa ini') });
    const r = await svc.ajukan({ id_siswa: [S1, S1], id_semester: SEM }, aktor);
    expect(sql).toHaveLength(1);
    expect(r.data).toMatchObject({ berhasil: 0, gagal: 1, hasil: [{ status: 403 }] });
    const b = buat({ galat: () => galatBt('BT409', 'Rapor berstatus DIAJUKAN') });
    expect((await b.svc.ajukan({ id_siswa: [S1], id_semester: SEM }, aktor)).data?.hasil[0]).toMatchObject({ status: 409 });
  });

  it('galat yang bukan kesalahan data siswa (koneksi putus) dilempar, bukan dicatat sebagai hasil', async () => {
    const { svc } = buat({ galat: () => new Error('koneksi putus') });
    await expect(svc.ajukan({ id_siswa: [S1], id_semester: SEM }, aktor)).rejects.toThrow('koneksi putus');
  });

  it('kembalikan mengirim catatan ke sp_kembalikan_rapor', async () => {
    const { svc, sql } = buat();
    const r = await svc.kembalikan({ id_siswa: [S1], id_semester: SEM, catatan: 'Perbaiki catatan' }, { id: 'kepsek', roles: ['KEPALA_SEKOLAH'] });
    expect(sql[0]).toContain('sp_kembalikan_rapor');
    expect(sql[0]).toContain('Perbaiki catatan');
    expect(r.data?.berhasil).toBe(1);
  });

  it('bukaPersetujuan mengirim alasan ke sp_buka_persetujuan_rapor; penolakan 409 (data tujuan sudah ada) dilaporkan per siswa', async () => {
    const { svc, sql } = buat();
    const r = await svc.bukaPersetujuan({ id_siswa: [S1], id_semester: SEM, alasan: 'Keputusan salah ketik' }, { id: 'admin', roles: ['ADMIN_JENJANG'] });
    expect(sql[0]).toContain('sp_buka_persetujuan_rapor');
    expect(sql[0]).toContain('Keputusan salah ketik');
    expect(r.data?.berhasil).toBe(1);
    const b = buat({ galat: () => galatBt('BT409', 'Siswa sudah punya absensi, nilai, atau rapor di rombel tujuan; persetujuan tidak dapat dibuka') });
    expect((await b.svc.bukaPersetujuan({ id_siswa: [S1], id_semester: SEM, alasan: 'Koreksi' }, aktor)).data?.hasil[0]).toMatchObject({ berhasil: false, status: 409 });
  });
});

describe('RaporService.simpanCatatan', () => {
  const dto = { id_siswa: S1, id_semester: SEM, catatan_wali_kelas: 'Rajin', sakit: 1, keputusan: 'NAIK' as const };
  /** Antrean $queryRaw: rombel siswa, lalu semester (periksaCatatan), lalu tingkat rombel (hanya bila ada keputusan). */
  const genap = (tingkat = '7') => [[{ id_rombel: 'ro-1' }], [{ semester_ke: 2, tgl_mulai: new Date('2027-01-04'), tgl_selesai: new Date('2027-06-19') }], [{ tingkat }]];
  const ganjil = () => [[{ id_rombel: 'ro-1' }], [{ semester_ke: 1, tgl_mulai: new Date('2026-07-13'), tgl_selesai: new Date('2026-12-19') }], [{ tingkat: '7' }]];

  it('wali kelas rombel itu: INSERT mentah berkolom minimal, lalu update hanya kolom yang dikirim', async () => {
    const { svc, upserts, sisipan } = buat({ baris: genap() });
    await svc.simpanCatatan(dto, user('WALI_KELAS', 'u-wali'), aktor);
    expect(sisipan).toHaveLength(1);
    expect(sisipan[0]).toContain('INSERT INTO rapor_catatan (id_siswa, id_semester, id_rombel, id_wali_kelas, sakit, izin, alpha)');
    expect(sisipan[0]).toContain('ON CONFLICT (id_siswa, id_semester) DO NOTHING');
    expect(sisipan[0]).not.toMatch(/status_rapor|is_locked/); // kolom terlarang bagi siakad_app tidak pernah disebut
    expect(sisipan[0]).toContain(`${S1},${SEM},ro-1,g-1,${S1},${SEM}`);
    expect(upserts[0]).toMatchObject({ where: { id_siswa_id_semester: { id_siswa: S1, id_semester: SEM } }, data: { catatan_wali_kelas: 'Rajin', sakit: 1, keputusan: 'NAIK' } });
    expect(Object.keys((upserts[0] as { data: object }).data)).not.toContain('izin');
  });

  it('baris baru terisi dari rekap absensi, bukan 0 bawaan kolom (kehadiran awal rapor dan PDF)', async () => {
    const { svc, sisipan } = buat({ baris: genap() });
    await svc.simpanCatatan({ id_siswa: S1, id_semester: SEM, catatan_wali_kelas: 'Rajin' }, user('WALI_KELAS', 'u-wali'), aktor); // PUT parsial: tanpa sakit/izin/alpha
    expect(sisipan[0]).toContain('LEFT JOIN rekap_absensi_bulanan r ON r.id_siswa =');
    expect(sisipan[0]).toMatch(/COALESCE\(sum\(r\.total_sakit\), 0\)::int, COALESCE\(sum\(r\.total_izin\), 0\)::int, COALESCE\(sum\(r\.total_alpha\), 0\)::int/);
  });

  it('bukan wali kelas rombel itu 403; kepala sekolah juga 403 (hanya menyetujui); admin boleh', async () => {
    await expect(buat({ baris: [[{ id_rombel: 'ro-1' }]] }).svc.simpanCatatan(dto, user('WALI_KELAS', 'u-lain'), aktor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat({ baris: [[{ id_rombel: 'ro-1' }]] }).svc.simpanCatatan(dto, user('KEPALA_SEKOLAH', 'u-ks'), aktor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat({ baris: genap() }).svc.simpanCatatan(dto, user('ADMIN_JENJANG', 'u-admin'), aktor)).resolves.toBeDefined();
  });

  const galatField = async (baris: unknown[][], d: object) => {
    const e = await buat({ baris }).svc.simpanCatatan({ id_siswa: S1, id_semester: SEM, ...d }, user('WALI_KELAS', 'u-wali'), aktor).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(UnprocessableEntityException);
    return JSON.stringify((e as UnprocessableEntityException).getResponse());
  };

  it('BUG-083/084: semester Ganjil tanpa keputusan; kelas bukan akhir tanpa LULUS; kelas akhir tanpa NAIK (SMP: akhir = 9)', async () => {
    expect(await galatField(ganjil(), { keputusan: 'NAIK' })).toContain('hanya diisi pada semester Genap');
    expect(await galatField(genap('7'), { keputusan: 'LULUS' })).toContain('Naik ke kelas 8 atau Tinggal di kelas 7');
    expect(await galatField(genap('9'), { keputusan: 'NAIK' })).toContain('Lulus atau Tinggal di kelas 9');
    await expect(buat({ baris: genap('9') }).svc.simpanCatatan({ id_siswa: S1, id_semester: SEM, keputusan: 'LULUS' }, user('WALI_KELAS', 'u-wali'), aktor)).resolves.toBeDefined();
    await expect(buat({ baris: genap('9') }).svc.simpanCatatan({ id_siswa: S1, id_semester: SEM, keputusan: 'TINGGAL' }, user('WALI_KELAS', 'u-wali'), aktor)).resolves.toBeDefined();
    await expect(buat({ baris: ganjil() }).svc.simpanCatatan({ id_siswa: S1, id_semester: SEM, keputusan: null }, user('WALI_KELAS', 'u-wali'), aktor)).resolves.toBeDefined();
  });

  it('BUG-087: sakit + izin + alpha tidak melebihi hari semester (Senin-Sabtu); nilai lama ikut dihitung pada PUT parsial', async () => {
    expect(await galatField(genap(), { sakit: 366, izin: 366, alpha: 366 })).toContain('melebihi jumlah hari semester');
    // 2027-01-04 (Senin) s.d. 2027-06-19 (Sabtu) = 24 pekan x 6 hari = 144 hari.
    await expect(buat({ baris: genap() }).svc.simpanCatatan({ id_siswa: S1, id_semester: SEM, sakit: 100, izin: 40, alpha: 4 }, user('WALI_KELAS', 'u-wali'), aktor)).resolves.toBeDefined();
    expect(await galatField(genap(), { sakit: 100, izin: 40, alpha: 5 })).toContain('(145 hari)');
  });

  it('siswa tanpa rombel di semester itu 404; rapor DIAJUKAN 409', async () => {
    await expect(buat({ baris: [[{ id_rombel: null }]] }).svc.simpanCatatan(dto, user('WALI_KELAS', 'u-wali'), aktor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(buat({ baris: [[{ id_rombel: 'ro-1' }]], catatan: { status_rapor: 'DIAJUKAN' } }).svc.simpanCatatan(dto, user('WALI_KELAS', 'u-wali'), aktor)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('RaporService.ubahDeskripsi', () => {
  const metaSas = [{ id_siswa: S1, id_semester: SEM, jenis_rapor: 'SAS' }];
  const catatanDraft = [{ status_rapor: 'DRAFT', is_locked: false }];

  it('terkunci 423, tidak ada 404, bukan wali kelas 403, DIAJUKAN 409, urutan lock anti-deadlock AB-BA (AUD-07)', async () => {
    const e1 = await buat({ baris: [metaSas, catatanDraft, [{ id_rombel: 'ro-1', id_semester: SEM, id_mata_pelajaran: 'm-1', is_locked: true }]] })
      .svc.ubahDeskripsi('r-1', { deskripsi_capaian_custom: 'x' }, user('WALI_KELAS', 'u-wali'), aktor).catch((e) => e);
    expect(e1).toBeInstanceOf(HttpException);
    expect((e1 as HttpException).getStatus()).toBe(423);
    await expect(buat({ baris: [[]] }).svc.ubahDeskripsi('r-1', { deskripsi_capaian_custom: 'x' }, user('WALI_KELAS', 'u-wali'), aktor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(buat({ baris: [metaSas, [{ status_rapor: 'DIAJUKAN', is_locked: false }]] })
      .svc.ubahDeskripsi('r-1', { deskripsi_capaian_custom: 'x' }, user('WALI_KELAS', 'u-wali'), aktor)).rejects.toBeInstanceOf(ConflictException);
    await expect(buat({ baris: [metaSas, catatanDraft, [{ id_rombel: 'ro-1', id_semester: SEM, id_mata_pelajaran: 'm-1', is_locked: false }]] })
      .svc.ubahDeskripsi('r-1', { deskripsi_capaian_custom: 'x' }, user('WALI_KELAS', 'u-lain'), aktor)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('wali kelas: mengembalikan deskripsi efektif & mengunci rapor_catatan sebelum rapor_intrakurikuler', async () => {
    const { svc, updates, sql } = buat({ baris: [metaSas, catatanDraft, [{ id_rombel: 'ro-1', id_semester: SEM, id_mata_pelajaran: 'm-1', is_locked: false }]] });
    const r = await svc.ubahDeskripsi('r-1', { deskripsi_capaian_custom: ' Custom ' }, user('WALI_KELAS', 'u-wali'), aktor);
    expect(updates[0]).toMatchObject({ where: { id: 'r-1' }, data: { deskripsi_capaian_custom: 'Custom' } });
    expect(r.data).toEqual({ id: 'r-1', deskripsi_capaian: 'Custom' });
    const idxCat = sql.findIndex((q) => q.includes('FROM rapor_catatan') && q.includes('FOR UPDATE'));
    const idxRi = sql.findIndex((q) => q.includes('FROM rapor_intrakurikuler') && q.includes('FOR UPDATE'));
    expect(idxCat).toBeGreaterThan(-1);
    expect(idxRi).toBeGreaterThan(idxCat);
  });

  it('K13: guru pengampu/wali kelas dapat mengubah deskripsi Pengetahuan & Keterampilan terpisah; Merdeka ditolak 422', async () => {
    await expect(
      buat({ baris: [metaSas, catatanDraft, [{ id_rombel: 'ro-1', id_semester: SEM, id_mata_pelajaran: 'm-1', is_locked: false, jenis_kurikulum: 'MERDEKA', id_pengampu: 'pm-1' }]] })
        .svc.ubahDeskripsi('r-1', { deskripsi_pengetahuan_custom: 'P custom' }, user('GURU', 'u-guru'), aktor),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    const { svc, updates } = buat({
      baris: [metaSas, catatanDraft, [{ id_rombel: 'ro-1', id_semester: SEM, id_mata_pelajaran: 'm-1', is_locked: false, jenis_kurikulum: 'K13', id_pengampu: 'pm-1' }]],
    });
    const r = await svc.ubahDeskripsi(
      'r-1',
      { deskripsi_pengetahuan_custom: 'P custom', deskripsi_keterampilan_custom: 'K custom' },
      user('GURU', 'u-guru'),
      aktor,
    );
    expect(updates[0]).toMatchObject({
      where: { id_rapor: 'r-1' },
      data: { deskripsi_pengetahuan_custom: 'P custom', deskripsi_keterampilan_custom: 'K custom' },
    });
    expect(r.data).toMatchObject({ id: 'r-1', deskripsi_pengetahuan: 'P custom', deskripsi_keterampilan: 'K custom' });
  });

  it('AUD-07: multi-role WALI_KELAS 7-A + GURU Matematika 7-B saat buka daftar 7-B hanya melihat mapel yang diampu', async () => {
    const multiRole = {
      sub: 'u-multi',
      jenjang: ['SMP'] as Jenjang[],
      roles: [
        { role: 'WALI_KELAS' as Role, jenjang: 'SMP' as Jenjang },
        { role: 'GURU' as Role, jenjang: 'SMP' as Jenjang },
      ],
    };
    const { svc, sql } = buat({
      rombel: { id_wali_kelas: 'g-lain', wali_kelas: { id_user: 'u-wali-7b' } },
      pengampu: [{ id: 'pm-mtk', id_mata_pelajaran: 'm-mtk' } as never],
      baris: [[{ id: 'r-1', id_mata_pelajaran: 'm-mtk', nilai_akhir_angka: '88' }], [{ n: 1 }]],
    });
    const res = await svc.daftar({ id_rombel: 'ro-7b', id_semester: SEM }, multiRole);
    expect(res.data).toHaveLength(1);
    expect(sql[0]).toContain('m-mtk');
  });
});

describe('RaporService K13 (sikap & leger)', () => {
  it('daftarSikapK13 memverifikasi akses rombel dan mengembalikan baris sikap siswa', async () => {
    await expect(buat().svc.daftarSikapK13({ id_rombel: 'ro-1', id_semester: SEM }, user('WALI_KELAS', 'u-lain')))
      .rejects.toBeInstanceOf(ForbiddenException);
    const { svc } = buat({
      baris: [[{
        id_siswa: S1, nomor_urut: 1, nama_lengkap: 'Ani',
        predikat_spiritual: 'SB', deskripsi_spiritual: 'Taat ibadah',
        predikat_sosial: 'B', deskripsi_sosial: 'Disiplin',
        status_rapor: 'DRAFT', is_locked: false,
      }]],
    });
    const r = await svc.daftarSikapK13({ id_rombel: 'ro-1', id_semester: SEM }, user('WALI_KELAS', 'u-wali'));
    expect(r.data?.[0]?.predikat_spiritual).toBe('SB');
  });

  it('simpanSikapK13 menulis via INSERT/ON CONFLICT tanpa is_locked dan menolak rapor DIAJUKAN (409)', async () => {
    await expect(
      buat({ baris: [[{ id_rombel: 'ro-1' }]], catatan: { status_rapor: 'DIAJUKAN' } })
        .svc.simpanSikapK13({ id_siswa: S1, id_semester: SEM, predikat_spiritual: 'SB' }, user('WALI_KELAS', 'u-wali'), aktor),
    ).rejects.toBeInstanceOf(ConflictException);

    const { svc, sql } = buat({
      baris: [
        [{ id_rombel: 'ro-1' }],
        [{ id_siswa: S1, id_semester: SEM, predikat_spiritual: 'SB', deskripsi_spiritual: 'Taat', predikat_sosial: 'B', deskripsi_sosial: 'Jujur' }],
      ],
    });
    const r = await svc.simpanSikapK13(
      { id_siswa: S1, id_semester: SEM, predikat_spiritual: 'SB', deskripsi_spiritual: 'Taat', predikat_sosial: 'B', deskripsi_sosial: 'Jujur' },
      user('WALI_KELAS', 'u-wali'),
      aktor,
    );
    expect(r.data).toMatchObject({ predikat_spiritual: 'SB', predikat_sosial: 'B' });
    const upsertSql = sql.find((q) => q.includes('INSERT INTO rapor_sikap_k13'))!;
    expect(upsertSql).toBeDefined();
    expect(upsertSql).not.toContain('is_locked');
  });

  it('leger menggabungkan fn_leger_rombel dengan rincian P, K, dan KKM per mapel', async () => {
    const { svc } = buat({
      baris: [
        [{ jenis_kurikulum: 'K13' }],
        [{ id_mata_pelajaran: 'mp-1', kode_mapel: 'MTK', nama_mapel: 'Matematika', kkm: '75' }],
        [{ nomor_urut: 1, id_siswa: S1, nisn: '001', nama_lengkap: 'Ani', jumlah: '84.13', rata_rata: '84.13', peringkat: '1', peringkat_unik: '1' }],
        [{
          id_siswa: S1, kode_mapel: 'MTK', nilai_akhir_angka: '84.13', predikat: 'B',
          nilai_pengetahuan: '83.50', predikat_pengetahuan: 'B',
          nilai_keterampilan: '84.75', predikat_keterampilan: 'B', kkm: '75',
        }],
      ],
    });
    const r = await svc.leger({ id_rombel: 'ro-1', id_semester: SEM }, user('WALI_KELAS', 'u-wali'));
    expect(r.data?.jenis_kurikulum).toBe('K13');
    expect(r.data?.mapel[0]).toMatchObject({ kode_mapel: 'MTK', kkm: 75 });
    expect(r.data?.baris[0]?.nilai.MTK).toMatchObject({ akhir: 84.13, pengetahuan: 83.5, keterampilan: 84.75, kkm: 75 });
  });
});

describe('RaporService.daftar dan catatan', () => {
  const q = { id_rombel: 'ro-1', id_semester: SEM };

  it('wali kelas rombel lain 403; kepala sekolah boleh membaca semua rombel', async () => {
    await expect(buat().svc.daftar(q, user('WALI_KELAS', 'u-lain'))).rejects.toBeInstanceOf(ForbiddenException);
    const r = await buat({ baris: [[{ id: 'r-1', nilai_akhir_angka: '91.23' }], [{ n: 1 }]] }).svc.daftar(q, user('KEPALA_SEKOLAH', 'u-ks'));
    expect(r.data?.[0]?.nilai_akhir_angka).toBe(91.23); // Decimal dari database menjadi number
    expect(r.meta).toMatchObject({ total: 1, page: 1 });
  });

  it('catatan: status PDF diturunkan dari status rapor dan kesiapan PDF', async () => {
    const dasar = { nomor_urut: 1, nama_lengkap: 'A', catatan_wali_kelas: null, sakit: 0, izin: 0, alpha: 0, keputusan: null, is_locked: false, mapel_total: 14, mapel_lengkap: 14, mapel_di_bawah_kkm: 0 };
    const baris = [
      { ...dasar, id_siswa: S1, status_rapor: 'DISETUJUI', pdf_siap: true },
      { ...dasar, id_siswa: S2, status_rapor: 'DISETUJUI', pdf_siap: false },
      { ...dasar, id_siswa: S3, status_rapor: 'DRAFT', pdf_siap: false },
    ];
    const r = await buat({ baris: [baris] }).svc.catatan(q, user('ADMIN_JENJANG', 'u-admin'));
    expect(r.data?.map((x) => x.pdf)).toEqual(['SIAP', 'DIPROSES', 'BELUM']);
    expect(r.data?.[0]).not.toHaveProperty('pdf_siap');
  });

  it('catatan memuat mapel_basi (BUG-052), mapel_lm_kurang (BUG-056), rekap kehadiran (BUG-057), dan catatan_pengembalian (BUG-058)', async () => {
    const tgl = new Date('2026-11-23T08:00:00Z');
    const baris = [{
      id_siswa: S1, nomor_urut: 1, nama_lengkap: 'Ani', catatan_wali_kelas: 'Baik', sakit: 1, izin: 0, alpha: 0,
      rekap_sakit: 2, rekap_izin: 1, rekap_alpha: 0, keputusan: null, status_rapor: 'DRAFT', is_locked: false,
      mapel_total: 10, mapel_lengkap: 10, mapel_di_bawah_kkm: 0, mapel_basi: 2, mapel_lm_kurang: 1,
      catatan_pengembalian: 'Perbaiki deskripsi mapel IPA', dikembalikan_pada: tgl, pdf_siap: false,
    }];
    const r = await buat({ baris: [baris] }).svc.catatan(q, user('WALI_KELAS', 'u-wali'));
    expect(r.data?.[0]).toMatchObject({
      mapel_basi: 2,
      mapel_lm_kurang: 1,
      rekap_sakit: 2,
      rekap_izin: 1,
      rekap_alpha: 0,
      catatan_pengembalian: 'Perbaiki deskripsi mapel IPA',
      dikembalikan_pada: tgl.toISOString(),
    });
  });

  it('segarkanAbsensi (BUG-057): hanya wali kelas rombel itu atau admin, memperbarui baris DRAFT dari rekap_absensi_bulanan', async () => {
    await expect(buat().svc.segarkanAbsensi(q, user('WALI_KELAS', 'u-lain'), aktor)).rejects.toBeInstanceOf(ForbiddenException);
    const { svc, sisipan } = buat();
    const r = await svc.segarkanAbsensi(q, user('WALI_KELAS', 'u-wali'), aktor);
    expect(r.data).toEqual({ diperbarui: 1 });
    expect(sisipan[0]).toContain("c.status_rapor = 'DRAFT' AND NOT c.is_locked");
    expect(sisipan[0]).toContain('rekap_absensi_bulanan');
  });
});

describe('RaporService.hitungRombel', () => {
  const dto = { id_rombel: 'ro-1', id_semester: SEM };
  const hasilMapel = { dihitung: 30, belum_lengkap: 2, terkunci: 1, dilewati_agama: 0 };

  it('menghitung semua mapel aktif rombel (satu transaksi per mapel) dan menjumlahkan hasilnya', async () => {
    const { svc, sql } = buat({ pengampu: [{ id: 'pm-1' }, { id: 'pm-2' }, { id: 'pm-3' }], baris: [[{ hasil: hasilMapel }], [{ hasil: hasilMapel }], [{ hasil: hasilMapel }]] });
    const r = await svc.hitungRombel(dto, user('WALI_KELAS', 'u-wali'), aktor);
    expect(sql.filter((t) => t.includes('sp_hitung_rapor_rombel'))).toHaveLength(3);
    expect(sql[0]).toContain('pm-1,SAS');
    expect(r.data).toEqual({ mapel_total: 3, mapel_diproses: 3, rapor_dihitung: 90, belum_lengkap: 6, terkunci: 3, gagal: [] });
  });

  it('mapel yang sedang dihitung sesi lain (409) dicatat di gagal[]; mapel lain tetap dihitung', async () => {
    const { svc } = buat({
      pengampu: [{ id: 'pm-1' }, { id: 'pm-2' }],
      baris: [[{ hasil: hasilMapel }]],
      galat: (_i, t) => (t.includes('pm-2') ? galatBt('BT409', 'Rapor mapel ini sedang dihitung pengguna lain') : null),
    });
    const r = await svc.hitungRombel(dto, user('ADMIN_JENJANG', 'u-admin'), aktor);
    expect(r.data).toMatchObject({ mapel_total: 2, mapel_diproses: 1, rapor_dihitung: 30 });
    expect(r.data?.gagal).toEqual([{ id_pengampu: 'pm-2', pesan: 'Rapor mapel ini sedang dihitung pengguna lain', status: 409 }]);
  });

  it('bukan wali kelas rombel itu 403; tanpa pengampu hasilnya nol', async () => {
    await expect(buat({ pengampu: [{ id: 'pm-1' }] }).svc.hitungRombel(dto, user('WALI_KELAS', 'u-lain'), aktor)).rejects.toBeInstanceOf(ForbiddenException);
    const r = await buat({ pengampu: [] }).svc.hitungRombel(dto, user('WALI_KELAS', 'u-wali'), aktor);
    expect(r.data).toMatchObject({ mapel_total: 0, mapel_diproses: 0 });
  });
});
