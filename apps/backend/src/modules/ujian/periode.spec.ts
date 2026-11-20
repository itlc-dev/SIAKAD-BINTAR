import { BadRequestException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { kartuKosong, perluEvaluasiKartu, periksaRentang, tanggalSah } from './periode';
import { PeriodeUjianService } from './periode.service';

describe('tanggalSah dan periksaRentang (ADM-37)', () => {
  it('menerima tanggal kalender yang sah dan menolak yang tidak ada', () => {
    expect(tanggalSah('2026-11-20')?.toISOString()).toBe('2026-11-20T00:00:00.000Z');
    expect(tanggalSah('2028-02-29')).toBeInstanceOf(Date); // tahun kabisat
    expect(tanggalSah('2026-02-29')).toBeNull();
    expect(tanggalSah('2026-13-01')).toBeNull();
  });

  it('rentang sah: selesai sama dengan mulai boleh (ujian satu hari)', () => {
    expect(periksaRentang('2026-11-09', '2026-11-20')).toEqual([]);
    expect(periksaRentang('2026-11-09', '2026-11-09')).toEqual([]);
  });

  it('selesai sebelum mulai ditolak pada field tgl_selesai; tanggal fiktif ditolak per field', () => {
    expect(periksaRentang('2026-11-20', '2026-11-09')).toEqual([{ field: 'tgl_selesai', message: 'Tanggal selesai tidak boleh sebelum tanggal mulai' }]);
    expect(periksaRentang('2026-02-30', '2026-11-09').map((g) => g.field)).toEqual(['tgl_mulai']);
    expect(periksaRentang('2026-02-30', '2026-04-31').map((g) => g.field)).toEqual(['tgl_mulai', 'tgl_selesai']);
  });
});

describe('perluEvaluasiKartu', () => {
  const aktif = (tgl_mulai: string) => ({ is_active: true, tgl_mulai });
  const mati = (tgl_mulai: string) => ({ is_active: false, tgl_mulai });
  it('menjadi aktif: ya', () => expect(perluEvaluasiKartu(mati('2026-11-09'), aktif('2026-11-09'))).toBe(true));
  it('tetap aktif dan tgl_mulai berubah: ya (definisi tunggakan bergeser)', () => expect(perluEvaluasiKartu(aktif('2026-11-09'), aktif('2026-11-12'))).toBe(true));
  it('tetap aktif dan hanya tgl_selesai atau jenis berubah: tidak', () => expect(perluEvaluasiKartu(aktif('2026-11-09'), aktif('2026-11-09'))).toBe(false));
  it('nonaktif atau dinonaktifkan: tidak', () => {
    expect(perluEvaluasiKartu(mati('2026-11-09'), mati('2026-11-12'))).toBe(false);
    expect(perluEvaluasiKartu(aktif('2026-11-09'), mati('2026-11-09'))).toBe(false);
  });
  it('kartuKosong memuat keempat status bernilai 0', () => expect(kartuKosong()).toEqual({ REGULAR_UNLOCKED: 0, TEMPORARY_OVERRIDE: 0, EXPIRED_OVERRIDE: 0, BLOCKED: 0 }));
});

// ─── PeriodeUjianService (tabel dan fungsi SQL palsu) ──────────────────────────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const ID = '22222222-2222-4222-8222-222222222222';
const ID_SEMESTER = '33333333-3333-4333-8333-333333333333';
const aktor = { id: 'u-aj', roles: ['ADMIN_JENJANG'] };

function siapkan(o: { lama?: Baris | null; jadwalLuar?: number; semester?: boolean; aktifLain?: number } = {}) {
  const lama = o.lama === undefined ? { tgl_mulai: new Date('2026-11-09T00:00:00Z'), tgl_selesai: new Date('2026-11-20T00:00:00Z'), is_active: true } : o.lama;
  const sql: string[] = [];
  const diubah: Baris[] = [];
  const dibuat: Baris[] = [];
  const baris = (is_active: boolean) => ({
    id: ID, id_semester: ID_SEMESTER, jenis_ujian: 'PTS', tgl_mulai: new Date('2026-11-09T00:00:00Z'), tgl_selesai: new Date('2026-12-31T00:00:00Z'),
    is_active, status_penempatan: 'BELUM', semester: { nama: 'Semester Ganjil' }, _count: { jadwal_ujian: 0 },
  });
  const tx: Baris = {
    $queryRaw: (s: TemplateStringsArray) => {
      const teks = s.join('?');
      sql.push(teks);
      return Promise.resolve(teks.includes('sp_generate_hak_akses') ? [{ n: 280 }] : lama ? [lama] : []);
    },
    periodeUjian: {
      update: ({ data }: Baris) => { diubah.push(data); return Promise.resolve({}); },
      create: ({ data }: Baris) => { dibuat.push(data); return Promise.resolve({ id: ID }); },
      findMany: () => Promise.resolve([baris(diubah.some((d) => d.is_active) || (lama?.is_active ?? false))]),
      count: () => Promise.resolve(o.aktifLain ?? 0),
    },
    jadwalUjian: { count: () => Promise.resolve(o.jadwalLuar ?? 0) },
    semester: { count: () => Promise.resolve(o.semester === false ? 0 : 1) },
    hakAksesKartuUjian: { groupBy: () => Promise.resolve([{ id_periode_ujian: ID, status_akses: 'BLOCKED', _count: { _all: 131 } }, { id_periode_ujian: ID, status_akses: 'REGULAR_UNLOCKED', _count: { _all: 149 } }]) },
  };
  const tenant = { transaksi: (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { svc: new PeriodeUjianService(tenant as any), sql, diubah, dibuat };
}

describe('PeriodeUjianService.buat', () => {
  it('membuat periode TIDAK aktif dan tidak mengevaluasi kartu', async () => {
    const { svc, dibuat, sql } = siapkan();
    const r = await svc.buat({ id_semester: ID_SEMESTER, jenis_ujian: 'PAS', tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-12' }, aktor);
    expect(dibuat[0]).toMatchObject({ jenis_ujian: 'PAS', is_active: false });
    expect(r.data.siswa_diproses).toBeNull();
    expect(sql.some((s) => s.includes('sp_generate_hak_akses'))).toBe(false);
  });

  it('semester tidak ada: 422 pada field id_semester', async () => {
    const { svc } = siapkan({ semester: false });
    await expect(svc.buat({ id_semester: ID_SEMESTER, jenis_ujian: 'PAS', tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-12' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('selesai sebelum mulai: 422 sebelum menyentuh database', async () => {
    const { svc, dibuat } = siapkan();
    await expect(svc.buat({ id_semester: ID_SEMESTER, jenis_ujian: 'PAS', tgl_mulai: '2026-12-12', tgl_selesai: '2026-12-01' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(dibuat).toHaveLength(0);
  });
});

describe('PeriodeUjianService.ubah', () => {
  it('memperpanjang tgl_selesai periode aktif: tersimpan dan TIDAK mengevaluasi ulang kartu', async () => {
    const { svc, diubah, sql } = siapkan();
    const r = await svc.ubah(ID, { tgl_selesai: '2026-12-31' }, aktor);
    expect(diubah[0]).toMatchObject({ tgl_selesai: new Date('2026-12-31T00:00:00Z') });
    expect(r.data.siswa_diproses).toBeNull();
    expect(sql.some((s) => s.includes('sp_generate_hak_akses'))).toBe(false);
  });

  it('mengaktifkan periode: menjalankan sp_generate_hak_akses dan melaporkan jumlah siswa', async () => {
    const { svc, sql } = siapkan({ lama: { tgl_mulai: new Date('2026-11-09T00:00:00Z'), tgl_selesai: new Date('2026-11-20T00:00:00Z'), is_active: false } });
    const r = await svc.ubah(ID, { is_active: true }, aktor);
    expect(sql.some((s) => s.includes('sp_generate_hak_akses'))).toBe(true);
    expect(r.data.siswa_diproses).toBe(280);
    expect(r.message).toContain('280 siswa');
  });

  it('mengubah tgl_mulai periode aktif: mengevaluasi ulang karena tunggakan dihitung sampai tgl_mulai', async () => {
    const { svc, sql } = siapkan();
    await svc.ubah(ID, { tgl_mulai: '2026-11-12' }, aktor);
    expect(sql.some((s) => s.includes('sp_generate_hak_akses'))).toBe(true);
  });

  it('melaporkan jumlah periode lain yang juga aktif (peringatan dua periode aktif)', async () => {
    const { svc } = siapkan({ aktifLain: 1 });
    expect((await svc.ubah(ID, { jenis_ujian: 'PTS' }, aktor)).data.aktif_bersamaan).toBe(1);
  });

  it('jadwal ujian jatuh di luar rentang baru: 422 dan tidak ada yang tersimpan', async () => {
    const { svc, diubah } = siapkan({ jadwalLuar: 3 });
    await expect(svc.ubah(ID, { tgl_selesai: '2026-11-15' }, aktor)).rejects.toThrow('3 jadwal ujian jatuh di luar rentang');
    expect(diubah).toHaveLength(0);
  });

  it('mengubah hanya jenis_ujian tidak memeriksa jadwal', async () => {
    const { svc, diubah } = siapkan({ jadwalLuar: 3 });
    await svc.ubah(ID, { jenis_ujian: 'PAS' }, aktor);
    expect(diubah[0]).toMatchObject({ jenis_ujian: 'PAS' });
  });

  it('rentang gabungan (tgl_selesai baru < tgl_mulai lama) ditolak 422', async () => {
    const { svc } = siapkan();
    await expect(svc.ubah(ID, { tgl_selesai: '2026-11-01' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('periode tidak ada: 404; body kosong: 400', async () => {
    await expect(siapkan({ lama: null }).svc.ubah(ID, { is_active: true }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(siapkan().svc.ubah(ID, {}, aktor)).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('PeriodeUjianService.daftar', () => {
  it('mengembalikan jumlah siswa per status kartu dengan keempat kunci terisi', async () => {
    const { svc } = siapkan();
    // `muat` dipakai juga oleh daftar: findMany palsu mengembalikan satu periode.
    const r = await svc.daftar({}, aktor);
    expect(r.data[0]?.kartu).toEqual({ REGULAR_UNLOCKED: 149, TEMPORARY_OVERRIDE: 0, EXPIRED_OVERRIDE: 0, BLOCKED: 131 });
    expect(r.data[0]?.nama_semester).toBe('Semester Ganjil');
  });
});
