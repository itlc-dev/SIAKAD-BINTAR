import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { dariJam, JadwalService, keJam } from './jadwal.service';

// Tabel palsu di test: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'] };
const user = (role: Role, sub = 'u-1') => ({ sub, jenjang: ['SD'] as Jenjang[], roles: [{ role, jenjang: 'SD' as Jenjang }] });

/** TenantPrisma palsu: `transaksi` meneruskan `tx` yang sama dengan `db`. */
function tenant(tabel: Baris, raw: { query?: (...a: unknown[]) => unknown } = {}) {
  const tx = { $executeRaw: async () => 0, $queryRaw: raw.query ?? (async () => []), ...tabel };
  return { jenjang: 'SD' as Jenjang, db: tx, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
}

const slot = (hari: number, jam_ke: number) => ({ hari, jam_ke, jam_mulai: dariJam('07:00'), jam_selesai: dariJam('07:40') });
const barisJadwal = (o: Baris) => ({
  id: 'j-1', id_semester: 'sem', id_pengampu: 'pm-x', id_guru: 'g-x', id_rombel: 'r-x', id_slot_jam: 's-1', id_ruangan: null,
  slot_jam: slot(1, 2), pengampu: { mata_pelajaran: { kode_mapel: 'MTK', nama_mapel: 'Matematika' } },
  guru: { nama_lengkap: 'Bu Ani' }, rombel: { nama_rombel: '7A' }, ruangan: null, ...o,
});
const pm = { id_guru: 'g-1', id_rombel: 'r-1', id_semester: 'sem', rombel: { id_ruangan: 'ru-1' } };

describe('jam HH:mm', () => {
  it('bolak-balik Date TIME <-> HH:mm', () => {
    expect(keJam(dariJam('07:05'))).toBe('07:05');
    expect(keJam(dariJam('23:59'))).toBe('23:59');
  });
});

describe('JadwalService.listPelajaran', () => {
  const db = { semester: { findFirst: async () => ({ id: 'sem', nama: 'Ganjil' }) }, jadwalPelajaran: { findMany: async () => [] } };

  it('tanpa filter atau lebih dari satu filter = 400', async () => {
    const svc = new JadwalService(tenant(db) as never);
    await expect(svc.listPelajaran({}, user('ADMIN_JENJANG'))).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.listPelajaran({ id_rombel: 'r-1', id_guru: 'g-1' }, user('ADMIN_JENJANG'))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('satu filter: semester kosong memakai semester aktif', async () => {
    let where: Baris = {};
    const svc = new JadwalService(tenant({ ...db, jadwalPelajaran: { findMany: async (a: Baris) => { where = a.where; return [barisJadwal({})]; } } }) as never);
    const r = await svc.listPelajaran({ id_guru: 'g-1' }, user('STAF_TU'));
    expect(where).toEqual({ id_semester: 'sem', id_guru: 'g-1' });
    expect(r[0]).toMatchObject({ hari: 1, jam_ke: 2, jam_mulai: '07:00', nama_mapel: 'Matematika', nama_ruangan: null });
  });
});

describe('JadwalService.listPelajaran: wali kelas (BUG-081)', () => {
  const buat = (waliBenar: boolean) => new JadwalService(tenant({
    semester: { findFirst: async () => ({ id: 'sem' }) },
    rombel: { findFirst: async () => (waliBenar ? { id: 'r-1' } : null) },
    jadwalPelajaran: { findMany: async () => [barisJadwal({})] },
  }) as never);

  it('wali kelas hanya boleh membaca jadwal rombel yang diwalikannya', async () => {
    await expect(buat(true).listPelajaran({ id_rombel: 'r-1' }, user('WALI_KELAS'))).resolves.toHaveLength(1);
    await expect(buat(false).listPelajaran({ id_rombel: 'r-2' }, user('WALI_KELAS'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(buat(true).listPelajaran({ id_guru: 'g-1' }, user('WALI_KELAS'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('TU dan admin membaca semua tanpa pemeriksaan wali', async () => {
    await expect(buat(false).listPelajaran({ id_rombel: 'r-2' }, user('STAF_TU'))).resolves.toHaveLength(1);
    await expect(buat(false).listPelajaran({ id_guru: 'g-1' }, user('ADMIN_JENJANG'))).resolves.toHaveLength(1);
  });
});

describe('JadwalService.buatPelajaran', () => {
  it('guru sudah mengajar di jam yang sama = 409 dengan nama pelajaran yang bentrok, sp tidak dipanggil', async () => {
    let dipanggil = false;
    const svc = new JadwalService(tenant(
      { pengampuMapel: { findUnique: async () => pm }, jadwalPelajaran: { findMany: async () => [barisJadwal({ id_guru: 'g-1' })] } },
      { query: async () => { dipanggil = true; return [{ id: 'baru' }]; } },
    ) as never);
    const p = svc.buatPelajaran({ id_pengampu: 'pm-1', id_slot_jam: 's-1' }, aktor);
    await expect(p).rejects.toBeInstanceOf(ConflictException);
    await expect(svc.buatPelajaran({ id_pengampu: 'pm-1', id_slot_jam: 's-1' }, aktor)).rejects.toThrow(/Guru sudah mengajar pada jam ini: Matematika · 7A · Bu Ani \(Senin jam ke-2\)/);
    expect(dipanggil).toBe(false);
  });

  it('rombel dan ruang bentrok punya pesannya sendiri', async () => {
    const rombel = new JadwalService(tenant({
      pengampuMapel: { findUnique: async () => pm }, jadwalPelajaran: { findMany: async () => [barisJadwal({ id_rombel: 'r-1' })] },
    }) as never);
    await expect(rombel.buatPelajaran({ id_pengampu: 'pm-1', id_slot_jam: 's-1' }, aktor)).rejects.toThrow(/Rombel sudah punya pelajaran/);
    const ruang = new JadwalService(tenant({
      pengampuMapel: { findUnique: async () => pm },
      jadwalPelajaran: { findMany: async () => [barisJadwal({ id_ruangan: 'ru-1', ruangan: { nama_ruangan: 'Lab IPA' } })] },
    }) as never);
    await expect(ruang.buatPelajaran({ id_pengampu: 'pm-1', id_slot_jam: 's-1' }, aktor)).rejects.toThrow(/Ruangan Lab IPA sudah dipakai/);
  });

  it('tidak bentrok: memanggil sp_simpan_jadwal lalu mengembalikan sel lengkap', async () => {
    let sql = '';
    const svc = new JadwalService(tenant(
      {
        pengampuMapel: { findUnique: async () => pm },
        jadwalPelajaran: { findMany: async () => [], findUniqueOrThrow: async () => barisJadwal({ id: 'baru' }) },
      },
      { query: async (s: unknown) => { sql = (s as string[]).join('?'); return [{ id: 'baru' }]; } },
    ) as never);
    const r = await svc.buatPelajaran({ id_pengampu: 'pm-1', id_slot_jam: 's-1' }, aktor);
    expect(sql).toContain('sp_simpan_jadwal');
    expect(r.data).toMatchObject({ id: 'baru', kode_mapel: 'MTK' });
    expect(r.message).toBe('Jadwal disimpan');
  });

  it('pengampu tidak ada: pemeriksaan awal dilewati, sp yang menolak', async () => {
    const galat = Object.assign(new Error('Pengampu tidak ditemukan'), { name: 'PrismaClientKnownRequestError', meta: { code: 'BT404' } });
    const svc = new JadwalService(tenant(
      { pengampuMapel: { findUnique: async () => null }, jadwalPelajaran: { findMany: async () => [] } },
      { query: async () => { throw galat; } },
    ) as never);
    await expect(svc.buatPelajaran({ id_pengampu: 'pm-x', id_slot_jam: 's-1' }, aktor)).rejects.toBe(galat);
  });
});

describe('JadwalService.ubahPelajaran dan hapus', () => {
  it('jadwal tidak ada = 404', async () => {
    const svc = new JadwalService(tenant({ jadwalPelajaran: { findUnique: async () => null } }) as never);
    await expect(svc.ubahPelajaran('j-x', { id_slot_jam: 's-2' }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.hapusPelajaran('j-x', aktor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('memindah ke jam yang sudah diisi guru yang sama = 409, jadwal sendiri dikecualikan', async () => {
    let where: Baris = {};
    const svc = new JadwalService(tenant({
      pengampuMapel: { findUnique: async () => pm },
      jadwalPelajaran: {
        findUnique: async () => ({ id_pengampu: 'pm-1', id_slot_jam: 's-1', id_ruangan: null }),
        findMany: async (a: Baris) => { where = a.where; return [barisJadwal({ id: 'j-2', id_guru: 'g-1' })]; },
      },
    }) as never);
    await expect(svc.ubahPelajaran('j-1', { id_slot_jam: 's-2' }, aktor)).rejects.toBeInstanceOf(ConflictException);
    expect(where).toMatchObject({ id_slot_jam: 's-2', id: { not: 'j-1' } });
  });

  it('BUG-036: id_ruangan undefined mempertahankan ruang lama; null mengosongkan ruang', async () => {
    const dikirim: unknown[][] = [];
    const buatSvc = () => new JadwalService(tenant(
      {
        pengampuMapel: { findUnique: async () => pm },
        jadwalPelajaran: {
          findUnique: async () => ({ id_pengampu: 'pm-1', id_slot_jam: 's-1', id_ruangan: 'ru-lama', id_semester: 'sem' }),
          findMany: async () => [],
          findUniqueOrThrow: async () => barisJadwal({ id: 'j-1' }),
        },
      },
      { query: async (_s: unknown, ...args: unknown[]) => { dikirim.push(args); return [{ id: 'j-1' }]; } },
    ) as never);
    await buatSvc().ubahPelajaran('j-1', { id_slot_jam: 's-2' }, aktor);
    await buatSvc().ubahPelajaran('j-1', { id_ruangan: null }, aktor);
    expect(dikirim[0]?.[3]).toBe('ru-lama');
    expect(dikirim[1]?.[3]).toBeNull();
  });
});

describe('JadwalService slot jam', () => {
  it('jam selesai sebelum mulai = 422; jam_ke ganda = 409', async () => {
    const svc = new JadwalService(tenant({ semester: { findFirst: async () => ({ id: 'sem', nama: 'Ganjil' }), findUnique: async () => ({ id: 'sem' }) }, slotJam: { findFirst: async () => ({ id: 's-0' }) } }) as never);
    await expect(svc.buatSlot({ hari: 1, jam_ke: 1, jam_mulai: '08:00', jam_selesai: '07:00', jenis: 'PELAJARAN' }, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.buatSlot({ hari: 1, jam_ke: 1, jam_mulai: '07:00', jam_selesai: '07:40', jenis: 'PELAJARAN' }, aktor))
      .rejects.toThrow('Jam ke-1 hari Senin sudah ada');
  });

  it('slot terpakai tidak dihapus (409), slot kosong dihapus', async () => {
    let dihapus = false;
    const dengan = (n: number) => new JadwalService(tenant({
      slotJam: { findUnique: async () => ({ id: 's-1', _count: { jadwal_pelajaran: n } }), delete: async () => { dihapus = true; } },
    }) as never);
    await expect(dengan(3).hapusSlot('s-1', aktor)).rejects.toThrow(/masih dipakai 3 jadwal/);
    expect(dihapus).toBe(false);
    await dengan(0).hapusSlot('s-1', aktor);
    expect(dihapus).toBe(true);
  });
});

describe('JadwalService slot per semester dan susunan hari (ACC-4: BUG-097, BUG-098)', () => {
  const semester = { findFirst: async () => ({ id: 'sem', nama: 'Ganjil' }), findUnique: async () => ({ id: 'sem' }) };
  const barisSlot = (o: Baris = {}) => ({ id: 's-1', id_semester: 'sem', hari: 1, jam_ke: 1, jam_mulai: dariJam('07:00'), jam_selesai: dariJam('07:40'), jenis: 'PELAJARAN', _count: { jadwal_pelajaran: 0 }, ...o });

  it('listSlot: bawaan semester aktif, atau semester yang dipilih; id_semester ikut di baris', async () => {
    const wheres: Baris[] = [];
    const svc = new JadwalService(tenant({ semester, slotJam: { findMany: async (a: Baris) => { wheres.push(a.where); return [barisSlot()]; } } }) as never);
    const r = await svc.listSlot({});
    await svc.listSlot({ id_semester: 'sem-lain', hari: 2 });
    expect(wheres).toEqual([{ id_semester: 'sem' }, { id_semester: 'sem-lain', hari: 2 }]);
    expect(r[0]).toMatchObject({ id_semester: 'sem', jam_mulai: '07:00' });
  });

  it('simpanSusunanHari memanggil sp_simpan_susunan_hari dengan JSON susunan, lalu mengembalikan jam hari itu', async () => {
    const sql: string[] = [];
    const svc = new JadwalService(tenant(
      { semester, slotJam: { findMany: async () => [barisSlot(), barisSlot({ id: 's-2', jam_ke: 2, jam_mulai: dariJam('07:40'), jam_selesai: dariJam('08:00'), jenis: 'ISTIRAHAT' })] } },
      { query: async (...a: unknown[]) => { sql.push(String((a[0] as string[]).join('?')) + '|' + a.slice(1).join(',')); return []; } },
    ) as never);
    const r = await svc.simpanSusunanHari({ hari: 1, slot: [
      { id: 's-1', jam_ke: 1, jam_mulai: '07:00', jam_selesai: '07:40', jenis: 'PELAJARAN' },
      { jam_ke: 2, jam_mulai: '07:40', jam_selesai: '08:00', jenis: 'ISTIRAHAT' },
    ] }, aktor);
    expect(sql[0]).toContain('sp_simpan_susunan_hari');
    expect(sql[0]).toContain('"jam_ke":2');
    expect(sql[0]).toContain('"id":null');
    expect(r.data).toHaveLength(2);
    expect(r.message).toBe('Susunan Senin disimpan (2 jam)');
  });

  it('simpanSusunanHari: jam selesai sebelum mulai = 422 sebelum menyentuh database', async () => {
    const svc = new JadwalService(tenant({ semester }) as never);
    await expect(svc.simpanSusunanHari({ hari: 1, slot: [{ jam_ke: 1, jam_mulai: '08:00', jam_selesai: '07:00', jenis: 'PELAJARAN' }] }, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('salinSlot: semester sama 422, semester tidak ada 404, selain itu menyebut jumlah slot tersalin', async () => {
    const buat = (ada: boolean, n: number) => new JadwalService(tenant({ semester: { findUnique: async () => (ada ? { id: 'x' } : null) } }, { query: async () => [{ n }] }) as never);
    await expect(buat(true, 1).salinSlot({ id_semester_asal: 'a', id_semester_tujuan: 'a' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(buat(false, 1).salinSlot({ id_semester_asal: 'a', id_semester_tujuan: 'b' }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    expect((await buat(true, 38).salinSlot({ id_semester_asal: 'a', id_semester_tujuan: 'b' }, aktor)).message).toBe('38 jam bel tersalin');
    expect((await buat(true, 0).salinSlot({ id_semester_asal: 'a', id_semester_tujuan: 'b' }, aktor)).message).toBe('Tidak ada jam bel baru yang perlu disalin');
  });
});

describe('JadwalService.tukarJadwal (BUG-096)', () => {
  const jad = (o: Baris) => ({ id_guru: 'g-1', id_slot_jam: 's-1', id_semester: 'sem', ...o });
  function siap(o: { a?: Baris | null; b?: Baris | null } = {}) {
    const sql: string[] = [];
    const tabel = {
      jadwalPelajaran: {
        findUnique: async (a: Baris) => (a.where.id === 'a' ? (o.a === undefined ? jad({ id_guru: 'g-a', id_slot_jam: 's-a' }) : o.a) : (o.b === undefined ? jad({ id_guru: 'g-b', id_slot_jam: 's-b' }) : o.b)),
        findMany: async () => [barisJadwal({ id: 'a' }), barisJadwal({ id: 'b' })],
      },
    };
    return { svc: new JadwalService(tenant(tabel, { query: async (...x: unknown[]) => { sql.push((x[0] as string[]).join('?')); return []; } }) as never), sql };
  }

  it('memanggil sp_tukar_jadwal dan mengembalikan kedua jadwal', async () => {
    const { svc, sql } = siap();
    const r = await svc.tukarJadwal({ id_a: 'a', id_b: 'b' }, aktor);
    expect(sql.some((q) => q.includes('sp_tukar_jadwal'))).toBe(true);
    expect(r.data).toHaveLength(2);
    expect(r.message).toBe('Jadwal ditukar');
  });

  it('jadwal yang tidak ada = 404 dan fungsi SQL tidak dipanggil', async () => {
    const { svc, sql } = siap({ b: null });
    await expect(svc.tukarJadwal({ id_a: 'a', id_b: 'b' }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    expect(sql.some((q) => q.includes('sp_tukar_jadwal'))).toBe(false);
  });
});

describe('JadwalService: bentrok guru lintas jenjang (BUG-094)', () => {
  const tabel = {
    pengampuMapel: { findUnique: async () => ({ id_guru: 'g-1', id_rombel: 'r-1', id_semester: 'sem', rombel: { id_ruangan: null } }) },
    guru: { findUnique: async () => ({ id_user: 'u-guru' }) },
    slotJam: { findUnique: async () => ({ hari: 1, jam_mulai: dariJam('07:00'), jam_selesai: dariJam('07:40') }) },
    semester: { findUnique: async () => ({ tgl_mulai: new Date('2026-07-13'), tgl_selesai: new Date('2026-12-19') }) },
    jadwalPelajaran: { findMany: async () => [], findUniqueOrThrow: async () => barisJadwal({}) },
  };
  const manager = (bentrokDi: string | null) => ({
    jenjang: (j: string) => ({
      $queryRaw: async () => (j === bentrokDi
        ? [{ nama_mapel: 'Matematika', nama_rombel: '7A', jam_ke: 2, jam_mulai: dariJam('07:00'), jam_selesai: dariJam('07:40') }]
        : []),
    }),
  });

  it('guru yang sama sudah mengajar di jenjang lain pada jam beririsan = 409 dengan rinciannya', async () => {
    const svc = new JadwalService(tenant(tabel) as never, manager('SMP') as never);
    const p = svc.buatPelajaran({ id_pengampu: 'pm-1', id_slot_jam: 's-1' }, aktor);
    await expect(p).rejects.toBeInstanceOf(ConflictException);
    await expect(svc.buatPelajaran({ id_pengampu: 'pm-1', id_slot_jam: 's-1' }, aktor)).rejects.toThrow('Guru ini sudah mengajar di SMP pada jam yang beririsan: Matematika · 7A (Senin jam ke-2, 07:00-07:40)');
  });

  it('tanpa bentrok di jenjang lain jadwal disimpan; jenjang yang gagal dibaca dilewati; jenjang sendiri tidak diperiksa', async () => {
    const rusak = { jenjang: (j: string) => ({ $queryRaw: async () => { if (j === 'SMP') throw new Error('koneksi'); return []; } }) };
    const svc = new JadwalService(tenant(tabel, { query: async () => [{ id: 'baru' }] }) as never, rusak as never);
    await expect(svc.buatPelajaran({ id_pengampu: 'pm-1', id_slot_jam: 's-1' }, aktor)).resolves.toBeDefined();
    const dipanggil: string[] = [];
    const catat = { jenjang: (j: string) => ({ $queryRaw: async () => { dipanggil.push(j); return []; } }) };
    await new JadwalService(tenant(tabel, { query: async () => [{ id: 'baru' }] }) as never, catat as never).buatPelajaran({ id_pengampu: 'pm-1', id_slot_jam: 's-1' }, aktor);
    expect(dipanggil).not.toContain('SD'); // tenant() palsu memakai jenjang SD
    expect(dipanggil).toContain('SMP');
  });
});

describe('JadwalService.saya', () => {
  const dasar = {
    semester: { findFirst: async () => ({ id: 'sem', nama: 'Ganjil 2026/2027' }) },
    slotJam: { findMany: async () => [] },
  };

  it('guru: jadwal difilter id_guru miliknya sendiri', async () => {
    let where: Baris = {};
    const svc = new JadwalService(tenant({
      ...dasar, guru: { findFirst: async () => ({ id: 'g-7' }) },
      rombel: { findMany: async (a: Baris) => (a.where.id_wali_kelas === 'g-7' ? [{ id: 'r-1', nama_rombel: '7A' }] : []) },
      jadwalPelajaran: { findMany: async (a: Baris) => { where = a.where; return []; } },
    }) as never);
    const r = await svc.saya({ hari: 2 }, user('GURU'));
    expect(where).toEqual({ id_semester: 'sem', id_guru: 'g-7', slot_jam: { hari: 2 } });
    expect(r).toMatchObject({ id_semester: 'sem', rombel: null, id_guru: 'g-7', rombel_wali: [{ id: 'r-1', nama_rombel: '7A' }], jadwal: [] });
  });

  it('siswa: rombel penempatannya; id_siswa dari klien diabaikan', async () => {
    let where: Baris = {};
    let cariSiswa: Baris = {};
    const svc = new JadwalService(tenant({
      ...dasar,
      siswa: { findFirst: async () => ({ id: 'sw-1' }) },
      penempatanSiswa: { findFirst: async (a: Baris) => { cariSiswa = a.where; return { rombel: { id: 'r-1', nama_rombel: '7A' } }; } },
      jadwalPelajaran: { findMany: async (a: Baris) => { where = a.where; return []; } },
    }) as never);
    const r = await svc.saya({ id_siswa: 'sw-lain' }, user('SISWA'));
    expect(cariSiswa.id_siswa).toBe('sw-1');
    expect(where).toEqual({ id_semester: 'sem', id_rombel: 'r-1' });
    expect(r.rombel).toEqual({ id: 'r-1', nama_rombel: '7A' });
  });

  it('siswa belum berrombel: jadwal kosong, bukan galat', async () => {
    const svc = new JadwalService(tenant({
      ...dasar, siswa: { findFirst: async () => ({ id: 'sw-1' }) }, penempatanSiswa: { findFirst: async () => null },
      jadwalPelajaran: { findMany: async () => { throw new Error('tidak boleh dipanggil'); } },
    }) as never);
    expect((await svc.saya({}, user('SISWA'))).jadwal).toEqual([]);
  });

  it('orang tua: id_siswa wajib (400) dan harus anaknya (403)', async () => {
    const svc = new JadwalService(tenant({ ...dasar, siswaOrtu: { findFirst: async () => null } }) as never);
    await expect(svc.saya({}, user('ORANG_TUA'))).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.saya({ id_siswa: 'sw-lain' }, user('ORANG_TUA'))).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('JadwalService: semester lampau terkunci (BUG-114)', () => {
  it('hapus jadwal pada semester lampau ditolak 423', async () => {
    const svc = new JadwalService(tenant({
      semester: {
        findFirst: async () => ({ id: 'sem-2', tgl_mulai: new Date('2027-01-04') }),
        findUnique: async () => ({ tgl_mulai: new Date('2026-07-13') }),
      },
      jadwalPelajaran: { findUnique: async () => ({ id: 'j-1', id_semester: 'sem-1' }), delete: async () => ({}) },
    }) as never);
    await expect(svc.hapusPelajaran('j-1', aktor)).rejects.toMatchObject({ status: 423 });
  });
});
