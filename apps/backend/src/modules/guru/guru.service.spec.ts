import { ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { bentrokUnik } from './akun-pegawai.service';
import { CreateGuruDto, DirektoriTendikQueryDto, ListPegawaiQueryDto, UpdateGuruDto } from './guru.dto';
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

function buat(o: { guru?: Baris | null; pengampu?: Baris[] } = {}) {
  const panggilan: Baris = {};
  const guru = {
    findMany: async (a: Baris) => { panggilan.findMany = a; return [baris()]; },
    count: async (a: Baris) => { panggilan.count = a; return 41; },
    findFirst: async (a: Baris) => { panggilan.findFirst = a; return o.guru === undefined ? baris() : o.guru; },
  };
  const tenant = {
    jenjang: 'SD',
    db: { guru, pengampuMapel: { findMany: async (a: Baris) => { panggilan.pengampu = a; return o.pengampu ?? []; } } },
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

describe('GuruService PRM-18 dan PRM-19', () => {
  it('PRM-19: fase diturunkan dari pengampu aktif semester aktif, unik dan urut A..F; tanpa pengampu kosong', async () => {
    const pengampu = [
      { id_guru: 'g-1', rombel: { kelas: { fase: 'D' } } },
      { id_guru: 'g-1', rombel: { kelas: { fase: 'C' } } },
      { id_guru: 'g-1', rombel: { kelas: { fase: 'D' } } },
      { id_guru: 'g-1', rombel: { kelas: { fase: null } } },
    ];
    const { svc, panggilan } = buat({ pengampu });
    const r = await svc.list({});
    expect(r.data[0]?.fase).toEqual(['C', 'D']);
    expect(panggilan.pengampu.where).toEqual({ id_guru: { in: ['g-1'] }, is_active: true, semester: { is_active: true } });
    expect((await buat().svc.get('g-1')).data.fase).toEqual([]);
  });

  it('PRM-18: filter jabatan, status kepegawaian, dan ada/tidak ada NIP', async () => {
    const { svc, panggilan } = buat();
    await svc.list({ jabatan: 'wali', status_kepegawaian: 'gty', ada_nip: true });
    expect(panggilan.count.where).toEqual({
      deleted_at: null,
      jabatan: { contains: 'wali', mode: 'insensitive' },
      status_kepegawaian: { equals: 'gty', mode: 'insensitive' },
      AND: [{ nip: { not: null } }, { nip: { not: '' } }],
    });
    await svc.list({ ada_nip: false });
    expect(panggilan.count.where).toEqual({ deleted_at: null, AND: [{ OR: [{ nip: null }, { nip: '' }] }] });
  });

  it('PRM-18: guru per mapel dan per fase memakai pengampu aktif di semester aktif', async () => {
    const { svc, panggilan } = buat();
    await svc.list({ id_mata_pelajaran: 'mp-1', fase: 'D' });
    expect(panggilan.count.where.pengampu_mapel).toEqual({
      some: { is_active: true, semester: { is_active: true }, id_mata_pelajaran: 'mp-1', rombel: { kelas: { fase: 'D' } } },
    });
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

describe('GuruService.update: nonaktif dan aktif kembali (BUG-101)', () => {
  const aktor = { id: 'u-9', roles: ['ADMIN_JENJANG'] };
  const ubah = (o: { lama?: Baris; wali?: Baris[]; ampu?: number; tercatat?: string[]; akunNonaktif?: boolean } = {}) => {
    const catatan: { hentikan: Baris[]; pulihkan: unknown[][]; dicari: unknown[][] } = { hentikan: [], pulihkan: [], dicari: [] };
    const tx = {
      guru: { findFirst: async () => o.lama ?? baris(), update: async (a: Baris) => baris({ is_active: a.data.is_active ?? true }) },
      rombel: { findMany: async () => o.wali ?? [] },
      pengampuMapel: { count: async () => o.ampu ?? 0 },
      $queryRaw: async () => [{ username: 'budi' }],
    };
    const akun = {
      ubahProfil: async () => undefined,
      hentikan: async (_tx: unknown, p: Baris) => { catatan.hentikan.push(p); return { roles: ['GURU'], akunDinonaktifkan: true }; },
      jejakNonaktif: async (...a: unknown[]) => { catatan.dicari.push(a); return { roles: o.tercatat ?? [], akunDinonaktifkan: o.akunNonaktif ?? false }; },
      pulihkan: async (...a: unknown[]) => { catatan.pulihkan.push(a); },
    };
    const tenant = { jenjang: 'SD', transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
    return { svc: new GuruService(tenant as never, akun as never), catatan };
  };

  it('menonaktifkan guru aktif: role GURU dan WALI_KELAS dicabut beserta sesinya, dengan jejak atas nama aktor', async () => {
    const { svc, catatan } = ubah();
    const r = await svc.update('g-1', { is_active: false }, aktor);
    expect(r.message).toMatch(/^Guru dinonaktifkan/);
    expect(catatan.hentikan).toHaveLength(1);
    expect(catatan.hentikan[0]).toMatchObject({ aktorId: 'u-9', tabel: 'guru', idProfil: 'g-1', idUser: 'u-1', roles: ['GURU', 'WALI_KELAS'], jenjang: 'SD' });
    expect(catatan.pulihkan).toHaveLength(0);
  });

  it('masih wali kelas atau mengampu: tetap dinonaktifkan, tetapi pesannya memperingatkan (bukan 409 seperti hapus)', async () => {
    const { svc, catatan } = ubah({ wali: [{ nama_rombel: '1-A' }], ampu: 24 });
    const r = await svc.update('g-1', { is_active: false }, aktor);
    expect(r.message).toContain('Peringatan');
    expect(r.message).toContain('wali kelas 1-A');
    expect(r.message).toContain('24 mata pelajaran');
    expect(catatan.hentikan).toHaveLength(1);
  });

  it('tanpa penugasan: pesan tidak memuat peringatan', async () => {
    const { svc } = ubah();
    expect((await svc.update('g-1', { is_active: false }, aktor)).message).not.toContain('Peringatan');
  });

  it('guru yang sudah nonaktif dikirimi is_active false lagi: tidak mencabut apa pun lagi', async () => {
    const { svc, catatan } = ubah({ lama: baris({ is_active: false }) });
    const r = await svc.update('g-1', { is_active: false }, aktor);
    expect(r.message).toBe('Guru diperbarui');
    expect(catatan.hentikan).toHaveLength(0);
    expect(catatan.pulihkan).toHaveLength(0);
  });

  it('mengaktifkan kembali: role yang tercatat dipulihkan', async () => {
    const { svc, catatan } = ubah({ lama: baris({ is_active: false }), tercatat: ['GURU'] });
    const r = await svc.update('g-1', { is_active: true }, aktor);
    expect(r.message).toMatch(/^Guru diaktifkan kembali/);
    expect(catatan.dicari[0]).toEqual([expect.anything(), 'guru', 'g-1', ['GURU', 'WALI_KELAS']]);
    expect(catatan.pulihkan[0]).toEqual([expect.anything(), 'u-1', ['GURU'], 'SD', false]);
  });

  it('akun yang ikut dinonaktifkan saat penonaktifan diaktifkan kembali bersama gurunya', async () => {
    const { svc, catatan } = ubah({ lama: baris({ is_active: false }), tercatat: ['GURU'], akunNonaktif: true });
    await svc.update('g-1', { is_active: true }, aktor);
    expect(catatan.pulihkan[0]).toEqual([expect.anything(), 'u-1', ['GURU'], 'SD', true]);
  });

  it('mengaktifkan kembali tanpa jejak (guru dinonaktifkan sebelum perbaikan ini): GURU dipulihkan sebagai cadangan', async () => {
    const { svc, catatan } = ubah({ lama: baris({ is_active: false }), tercatat: [] });
    await svc.update('g-1', { is_active: true }, aktor);
    expect(catatan.pulihkan[0]).toEqual([expect.anything(), 'u-1', ['GURU'], 'SD', false]);
  });

  it('mengubah profil tanpa menyentuh is_active: tidak ada pencabutan maupun pemulihan', async () => {
    const { svc, catatan } = ubah();
    await svc.update('g-1', { jabatan: 'Guru Kelas' }, aktor);
    expect(catatan.hentikan).toHaveLength(0);
    expect(catatan.pulihkan).toHaveLength(0);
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

describe('GuruService.tautkan (BUG-094)', () => {
  const aktor = { id: 'u-aj', roles: ['ADMIN_JENJANG'] };
  const akunLain = { id_user: 'u-lain', username: 'budi', nama_lengkap: 'Budi Santoso', no_hp: '0812', email: 'budi@mail.test' };
  function siap(o: { sudahGuru?: boolean; nipAda?: boolean } = {}) {
    const dibuat: Baris[] = [];
    const tautan: Baris[] = [];
    const tx = {
      guru: {
        findFirst: async (a: Baris) => (a.where.nip ? (o.nipAda ? { id: 'g-9' } : null) : (o.sudahGuru ? { id: 'g-1' } : null)),
        create: async (a: Baris) => { dibuat.push(a.data); return { ...baris(), ...a.data }; },
      },
    };
    const akun = { tautkan: async (_tx: unknown, p: Baris) => { tautan.push(p); return akunLain; } };
    const tenant = { jenjang: 'SMP', db: {}, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx), yayasan: {} };
    return { svc: new GuruService(tenant as never, akun as never), dibuat, tautan };
  }

  it('menautkan akun yang ada: guru dibuat dengan id_user akun itu, nama dari akun, tanpa akun baru', async () => {
    const { svc, dibuat, tautan } = siap();
    const r = await svc.tautkan({ username: 'budi', nip: '1980', jabatan: 'Guru Mapel' }, aktor);
    expect(tautan[0]).toMatchObject({ jenjang: 'SMP', role: 'GURU', username: 'budi' });
    expect(dibuat[0]).toMatchObject({ id_user: 'u-lain', nama_lengkap: 'Budi Santoso', nip: '1980', jabatan: 'Guru Mapel', no_hp: '0812' });
    expect(r.message).toBe('Akun guru ditautkan ke jenjang ini');
    expect(r.data.username).toBe('budi');
  });

  it('akun yang sudah menjadi guru di jenjang ini atau NIP yang dipakai = 409', async () => {
    await expect(siap({ sudahGuru: true }).svc.tautkan({ username: 'budi' }, aktor)).rejects.toThrow('Akun ini sudah menjadi guru di jenjang ini');
    await expect(siap({ nipAda: true }).svc.tautkan({ username: 'budi', nip: '1980' }, aktor)).rejects.toThrow('NIP sudah dipakai');
  });
});

describe('GuruService.direktori (F3-13 / R8)', () => {
  function buatDir() {
    const panggilan: Baris = {};
    const tenant = {
      jenjang: 'SMP',
      db: {
        guru: {
          findMany: async (a: Baris) => {
            panggilan.guru = a;
            return [
              { id: 'g-2', nama_lengkap: 'Dewi Pane', jabatan: 'Guru Mata Pelajaran' },
              { id: 'g-1', nama_lengkap: 'Ahmad Rahman', jabatan: 'Wali Kelas' },
            ];
          },
        },
        staf: {
          findMany: async (a: Baris) => {
            panggilan.staf = a;
            return [{ id: 's-1', nama_lengkap: 'Budi TU', jabatan: 'Staf TU', bagian: 'Tata Usaha' }];
          },
        },
        pengampuMapel: {
          findMany: async (a: Baris) => {
            panggilan.pengampu = a;
            return [
              { id_guru: 'g-1', mata_pelajaran: { nama_mapel: 'Matematika' } },
              { id_guru: 'g-1', mata_pelajaran: { nama_mapel: 'IPA' } },
              { id_guru: 'g-1', mata_pelajaran: { nama_mapel: 'Matematika' } },
            ];
          },
        },
      },
      yayasan: {},
    };
    return { svc: new GuruService(tenant as never, {} as never), panggilan };
  }

  it('menggabungkan guru dan staf aktif, urut nama, mapel unik terurut, dan tidak memuat data pribadi', async () => {
    const { svc, panggilan } = buatDir();
    const r = await svc.direktori({ page: 1, limit: 2 });
    expect(r.meta).toEqual({ page: 1, limit: 2, total: 3, total_pages: 2 });
    expect(r.data).toEqual([
      { id: 'g-1', jenis: 'GURU', nama_lengkap: 'Ahmad Rahman', jabatan: 'Wali Kelas', bagian: null, mata_pelajaran: ['IPA', 'Matematika'], jenjang: 'SMP' },
      { id: 's-1', jenis: 'STAF', nama_lengkap: 'Budi TU', jabatan: 'Staf TU', bagian: 'Tata Usaha', mata_pelajaran: [], jenjang: 'SMP' },
    ]);
    // Hanya mengambil kolom non-sensitif dari DB dan tidak ada field pribadi pada respons.
    expect(panggilan.guru.where).toMatchObject({ deleted_at: null, is_active: true });
    expect(panggilan.staf.where).toMatchObject({ deleted_at: null, is_active: true });
    expect(Object.keys(panggilan.guru.select)).toEqual(['id', 'nama_lengkap', 'jabatan']);
    expect(Object.keys(panggilan.staf.select)).toEqual(['id', 'nama_lengkap', 'jabatan', 'bagian']);
    for (const item of r.data) {
      for (const pribadi of ['nip', 'nuptk', 'tanggal_lahir', 'tempat_lahir', 'no_hp', 'email', 'agama', 'username', 'id_user']) {
        expect(item).not.toHaveProperty(pribadi);
      }
    }
  });

  it('filter jenis, jabatan, q, dan id_mata_pelajaran (filter mapel melewati staf)', async () => {
    const a = buatDir();
    await a.svc.direktori({ jenis: 'GURU', jabatan: 'wali', q: 'mat' });
    expect(a.panggilan.staf).toBeUndefined();
    expect(a.panggilan.guru.where).toMatchObject({
      jabatan: { contains: 'wali', mode: 'insensitive' },
      OR: expect.arrayContaining([
        { nama_lengkap: { contains: 'mat', mode: 'insensitive' } },
        { jabatan: { contains: 'mat', mode: 'insensitive' } },
      ]),
    });

    const b = buatDir();
    await b.svc.direktori({ jenis: 'STAF', q: 'tata' });
    expect(b.panggilan.guru).toBeUndefined();
    expect(b.panggilan.staf.where.OR).toHaveLength(3);

    const c = buatDir();
    const idMp = '11111111-1111-4111-8111-111111111111';
    await c.svc.direktori({ id_mata_pelajaran: idMp });
    expect(c.panggilan.staf).toBeUndefined();
    expect(c.panggilan.guru.where.pengampu_mapel).toEqual({
      some: { is_active: true, semester: { is_active: true }, id_mata_pelajaran: idMp },
    });
  });

  it('DTO DirektoriTendikQueryDto memvalidasi jenis, id_mata_pelajaran UUID, dan limit', async () => {
    const cek = async (plain: object) =>
      (await validate(plainToInstance(DirektoriTendikQueryDto, plain), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);
    expect(await cek({ q: 'ahmad', jenis: 'GURU', limit: '50' })).toEqual([]);
    expect(await cek({ jenis: 'LAIN', id_mata_pelajaran: 'bukan-uuid', limit: '101' })).toEqual(
      expect.arrayContaining(['jenis', 'id_mata_pelajaran', 'limit']),
    );
  });
});
