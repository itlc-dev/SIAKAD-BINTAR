import { ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { bentrokUnik } from './akun-pegawai.service';
import { CreateGuruDto, ListPegawaiQueryDto, UpdateGuruDto } from './guru.dto';
import { GuruService } from './guru.service';
import { CreateStafDto } from './staf.dto';

// Baris tabel palsu di test: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const tgl = new Date('2026-11-04T00:00:00.000Z');
const baris = (o: Baris = {}) => ({
  id: 'g-1', id_user: 'u-1', nip: '1980', nuptk: null, nama_lengkap: 'Budi', tempat_lahir: null,
  tanggal_lahir: new Date('1980-02-29T00:00:00.000Z'), jenis_kelamin: 'L', agama: null, pendidikan_terakhir: null,
  jabatan: null, status_kepegawaian: 'GTY', no_hp: null, email: null, is_active: true, deleted_at: null,
  created_at: tgl, updated_at: tgl, ...o,
});

function buat(o: { guru?: Baris | null } = {}) {
  const panggilan: Baris = {};
  const guru = {
    findMany: async (a: Baris) => { panggilan.findMany = a; return [baris()]; },
    count: async (a: Baris) => { panggilan.count = a; return 41; },
    findFirst: async (a: Baris) => { panggilan.findFirst = a; return o.guru === undefined ? baris() : o.guru; },
  };
  const tenant = {
    jenjang: 'SD',
    db: { guru },
    yayasan: { user: { findMany: async () => [{ id: 'u-1', username: 'budi' }] } },
  };
  return { svc: new GuruService(tenant as never, {} as never), panggilan };
}

describe('GuruService.saya', () => {
  it('mencari baris guru milik id_user dari token, bukan id dari klien', async () => {
    const { svc, panggilan } = buat();
    const r = await svc.saya('u-1');
    expect(panggilan.findFirst).toMatchObject({ where: { id_user: 'u-1', deleted_at: null } });
    expect(r.data).toMatchObject({ id: 'g-1', username: 'budi', nama_lengkap: 'Budi' });
  });

  it('akun tanpa baris guru di jenjang ini: 404', async () => {
    const { svc } = buat({ guru: null });
    await expect(svc.saya('u-9')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('GuruService.list dan get', () => {
  it('paginasi, hanya yang belum dihapus, urut nama, username dari yayasan, tanggal YYYY-MM-DD', async () => {
    const { svc, panggilan } = buat();
    const r = await svc.list({ page: 3, limit: 10 });
    expect(r.meta).toEqual({ page: 3, limit: 10, total: 41, total_pages: 5 });
    expect(panggilan.findMany).toMatchObject({ skip: 20, take: 10, where: { deleted_at: null } });
    expect(r.data[0]).toMatchObject({ username: 'budi', tanggal_lahir: '1980-02-29', created_at: '2026-11-04T00:00:00.000Z' });
  });

  it('q mencari nama, NIP, dan NUPTK; is_active menyaring', async () => {
    const { svc, panggilan } = buat();
    await svc.list({ q: 'bud', is_active: false });
    expect(panggilan.count.where).toEqual({
      deleted_at: null,
      is_active: false,
      OR: [
        { nama_lengkap: { contains: 'bud', mode: 'insensitive' } },
        { nip: { contains: 'bud', mode: 'insensitive' } },
        { nuptk: { contains: 'bud', mode: 'insensitive' } },
      ],
    });
  });

  it('get memakai findFirst dengan deleted_at null (KEP-04), 404 bila tidak ada', async () => {
    const { svc, panggilan } = buat();
    await svc.get('g-1');
    expect(panggilan.findFirst.where).toEqual({ id: 'g-1', deleted_at: null });
    await expect(buat({ guru: null }).svc.get('g-x')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('GuruService.remove (USL-009 b, BUG-013)', () => {
  const hapus = (o: { kunci?: Baris[]; wali?: Baris[]; ampu?: number } = {}) => {
    const catatan: Baris = { dihapus: false, dicabut: false, waliWhere: undefined, ampuWhere: undefined };
    const tx = {
      $queryRaw: async () => o.kunci ?? [{ id: 'g-1' }],
      guru: {
        findFirst: async () => baris(),
        update: async () => { catatan.dihapus = true; },
      },
      rombel: { findMany: async (a: Baris) => { catatan.waliWhere = a.where; return o.wali ?? []; } },
      pengampuMapel: { count: async (a: Baris) => { catatan.ampuWhere = a.where; return o.ampu ?? 0; } },
    };
    const tenant = { jenjang: 'SD', transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
    const akun = { cabut: async () => { catatan.dicabut = true; } };
    return { svc: new GuruService(tenant as never, akun as never), catatan };
  };
  const aktor = { id: 'u-9', roles: ['ADMIN_JENJANG'] };

  it('guru yang masih wali kelas semester aktif ditolak 409 dengan nama rombelnya, tanpa menghapus', async () => {
    const { svc, catatan } = hapus({ wali: [{ nama_rombel: '1-A' }, { nama_rombel: '1-B' }] });
    await expect(svc.remove('g-1', aktor)).rejects.toThrow('Guru masih wali kelas 1-A, 1-B pada semester aktif');
    await expect(svc.remove('g-1', aktor)).rejects.toBeInstanceOf(ConflictException);
    expect(catatan.waliWhere).toEqual({ id_wali_kelas: 'g-1', semester: { is_active: true } });
    expect(catatan.dihapus).toBe(false);
    expect(catatan.dicabut).toBe(false);
  });

  it('guru yang masih mengampu aktif pada semester aktif ditolak 409', async () => {
    const { svc, catatan } = hapus({ ampu: 2 });
    await expect(svc.remove('g-1', aktor)).rejects.toThrow('Guru masih mengampu 2 mata pelajaran pada semester aktif');
    expect(catatan.ampuWhere).toEqual({ id_guru: 'g-1', is_active: true, semester: { is_active: true } });
    expect(catatan.dihapus).toBe(false);
  });

  it('tanpa penugasan semester aktif: dihapus dan hak akun dicabut', async () => {
    const { svc, catatan } = hapus();
    const r = await svc.remove('g-1', aktor);
    expect(r.message).toBe('Guru dihapus');
    expect(catatan.dihapus).toBe(true);
    expect(catatan.dicabut).toBe(true);
  });

  it('guru tidak ada (kunci kosong) = 404', async () => {
    await expect(hapus({ kunci: [] }).svc.remove('g-x', aktor)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('bentrokUnik', () => {
  it('mengenali P2002 (model) dan P2010 + 23505 (raw SQL), bukan galat lain', () => {
    expect(bentrokUnik({ code: 'P2002' })).toBe(true);
    expect(bentrokUnik({ code: 'P2010', meta: { code: '23505' } })).toBe(true);
    expect(bentrokUnik({ code: 'P2010', meta: { code: '23503' } })).toBe(false);
    expect(bentrokUnik(new Error('x'))).toBe(false);
    expect(bentrokUnik(null)).toBe(false);
  });
});

describe('DTO guru dan staf', () => {
  const cek = async (cls: new () => object, plain: object) =>
    (await validate(plainToInstance(cls, plain), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);
  const dasar = { password: 'rahasia123', nama_lengkap: 'Budi Santoso' };

  it('menerima guru minimal dan memangkas spasi', async () => {
    const dto = plainToInstance(CreateGuruDto, { ...dasar, nama_lengkap: '  Budi ', email: ' Budi@Sekolah.Id ' });
    expect(await validate(dto)).toEqual([]);
    expect(dto.nama_lengkap).toBe('Budi');
    expect(dto.email).toBe('Budi@Sekolah.Id'); // huruf kecil dilakukan di service/akun, bukan di DTO
  });

  it('menolak kata sandi pendek, tanggal salah, jenis kelamin salah, dan field asing', async () => {
    expect(await cek(CreateGuruDto, { ...dasar, password: 'pendek' })).toContain('password');
    expect(await cek(CreateGuruDto, { ...dasar, tanggal_lahir: '29-02-1980' })).toContain('tanggal_lahir');
    expect(await cek(CreateGuruDto, { ...dasar, tanggal_lahir: '2026-02-30' })).toContain('tanggal_lahir');
    expect(await cek(CreateGuruDto, { ...dasar, jenis_kelamin: 'X' })).toContain('jenis_kelamin');
    expect(await cek(CreateGuruDto, { ...dasar, id_user: 'x' })).toContain('id_user');
    expect(await cek(CreateGuruDto, { ...dasar, username: 'Budi Besar' })).toContain('username');
  });

  it('PATCH tidak menerima password maupun username (diubah lewat /users)', async () => {
    expect(await cek(UpdateGuruDto, { password: 'rahasia123' })).toContain('password');
    expect(await cek(UpdateGuruDto, { username: 'budi' })).toContain('username');
    expect(await cek(UpdateGuruDto, { is_active: false, jabatan: 'Wakasek' })).toEqual([]);
  });

  it('staf: role hanya STAF_TU, KASIR, BENDAHARA', async () => {
    expect(await cek(CreateStafDto, { ...dasar, role: 'KASIR' })).toEqual([]);
    expect(await cek(CreateStafDto, { ...dasar, role: 'SUPER_ADMIN' })).toContain('role');
    expect(await cek(CreateStafDto, { ...dasar, role: 'GURU_BK' })).toContain('role');
  });

  it('query: is_active dari string, limit maksimum 100', async () => {
    const q = plainToInstance(ListPegawaiQueryDto, { is_active: 'false', page: '2', limit: '50' });
    expect(await validate(q)).toEqual([]);
    expect(q).toMatchObject({ is_active: false, page: 2, limit: 50 });
    expect(await cek(ListPegawaiQueryDto, { limit: '101' })).toContain('limit');
    expect(await cek(ListPegawaiQueryDto, { is_active: 'mungkin' })).toContain('is_active');
  });
});
