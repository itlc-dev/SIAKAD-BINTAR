import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import { periksaRentang, PenyiapanService } from './penyiapan.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'] };
const tgl = new Date('2026-11-23T00:00:00.000Z');
const TA = '11111111-1111-4111-8111-111111111111';
const KUR = '22222222-2222-4222-8222-222222222222';

interface Opsi { db?: Baris; yayasan?: Baris }

function layanan(jenjang: Jenjang, o: Opsi = {}) {
  const tx = { ...(o.db ?? {}) };
  const tenant = {
    jenjang,
    db: tx,
    yayasan: { kurikulum: { findMany: async () => [], findUnique: async () => ({ id: KUR }), ...(o.yayasan?.kurikulum ?? {}) } },
    transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx),
  };
  return new PenyiapanService(tenant as never);
}

const item = (predikat: string, nilai_min: number, nilai_maks: number) => ({ predikat, nilai_min, nilai_maks });
const SEED = [item('A', 90, 100), item('B', 80, 89.99), item('C', 70, 79.99), item('D', 0, 69.99)];

describe('periksaRentang (BUG-106)', () => {
  it('rentang seed (A-D, utuh 0-100 per 0,01) diterima, urutan masukan bebas', () => {
    expect(() => periksaRentang(SEED)).not.toThrow();
    expect(() => periksaRentang([...SEED].reverse())).not.toThrow();
  });

  it('celah antar rentang ditolak 422: nilai di celah tidak akan punya predikat di rapor', () => {
    const celah = [item('A', 90, 100), item('B', 80, 88), item('D', 0, 79.99)];
    expect(() => periksaRentang(celah)).toThrow(UnprocessableEntityException);
    expect(() => periksaRentang(celah)).toThrow(/celah antara B/);
  });

  it('tumpang tindih ditolak 409 dengan nama predikatnya', () => {
    const tabrak = [item('A', 90, 100), item('B', 80, 90), item('D', 0, 79.99)];
    expect(() => periksaRentang(tabrak)).toThrow(ConflictException);
    expect(() => periksaRentang(tabrak)).toThrow(/Rentang bertabrakan: B dan A/);
  });

  it('harus mulai dari 0 dan berakhir di 100', () => {
    expect(() => periksaRentang([item('A', 90, 100), item('B', 5, 89.99)])).toThrow('Rentang harus dimulai dari 0');
    expect(() => periksaRentang([item('A', 90, 99), item('B', 0, 89.99)])).toThrow('Rentang harus berakhir di 100');
  });

  it('predikat ganda dan minimum di atas maksimum ditolak 422', () => {
    expect(() => periksaRentang([item('A', 50, 100), item('A', 0, 49.99)])).toThrow('hanya boleh muncul satu kali');
    expect(() => periksaRentang([item('A', 60, 50), item('B', 0, 59.99)])).toThrow(/nilai minimum tidak boleh melebihi/);
  });

  it('bilangan pecahan tidak terkena galat pembulatan (89,99 lalu 90 bersambung)', () => {
    expect(() => periksaRentang([item('A', 90, 100), item('B', 0, 89.99)])).not.toThrow();
    expect(() => periksaRentang([item('A', 90.01, 100), item('B', 0, 89.99)])).toThrow(/celah/);
  });
});

describe('PenyiapanService.listBerlaku', () => {
  it('paginasi memotong hasil terurut dan total tetap jumlah seluruhnya', async () => {
    const rows = [3, 1, 2].map((n) => ({ id: `b-${n}`, id_tahun_ajaran: TA, tingkat: String(n), program_keahlian: null, id_kurikulum: KUR, created_at: tgl, updated_at: tgl }));
    const svc = layanan('SD', { db: { kurikulumBerlaku: { findMany: async () => rows } } });
    const r = await svc.listBerlaku({ page: 2, limit: 2 });
    expect(r.data.map((b) => b.id)).toEqual(['b-3']);
    expect(r.meta).toMatchObject({ page: 2, limit: 2, total: 3 });
  });

  it('menyertakan kode dan nama kurikulum dari yayasan, urut tingkat numerik lalu peminatan', async () => {
    const rows = [
      { id: 'b-3', id_tahun_ajaran: TA, tingkat: '10', program_keahlian: 'TKR', id_kurikulum: KUR, created_at: tgl, updated_at: tgl },
      { id: 'b-1', id_tahun_ajaran: TA, tingkat: '7', program_keahlian: null, id_kurikulum: KUR, created_at: tgl, updated_at: tgl },
      { id: 'b-2', id_tahun_ajaran: TA, tingkat: '10', program_keahlian: 'TSM', id_kurikulum: KUR, created_at: tgl, updated_at: tgl },
    ];
    const svc = layanan('SMKTR', {
      db: { kurikulumBerlaku: { findMany: async () => rows } },
      yayasan: { kurikulum: { findMany: async () => [{ id: KUR, kode: 'KM', nama: 'Kurikulum Merdeka' }] } },
    });
    const r = await svc.listBerlaku({ id_tahun_ajaran: TA });
    expect(r.data.map((b) => b.id)).toEqual(['b-1', 'b-3', 'b-2']);
    expect(r.data[0]).toMatchObject({ kode_kurikulum: 'KM', nama_kurikulum: 'Kurikulum Merdeka' });
  });
});

describe('PenyiapanService.buatBerlaku', () => {
  const dto = { id_tahun_ajaran: TA, tingkat: '1', id_kurikulum: KUR };
  const tabel = (o: { ta?: unknown; create?: (a: Baris) => Promise<unknown> } = {}) => ({
    tahunAjaran: { findUnique: async () => (o.ta === undefined ? { id: TA } : o.ta) },
    kurikulumBerlaku: {
      create: o.create ?? (async (a: Baris) => ({ id: 'b-1', created_at: tgl, updated_at: tgl, ...a.data })),
    },
  });

  it('tingkat di luar jenjang ditolak 422', async () => {
    await expect(layanan('SD', { db: tabel() }).buatBerlaku({ ...dto, tingkat: '10' }, aktor)).rejects.toThrow(/tidak berlaku untuk SD/);
  });

  it('peminatan hanya untuk SMK', async () => {
    await expect(layanan('SD', { db: tabel() }).buatBerlaku({ ...dto, program_keahlian: 'TKR' }, aktor)).rejects.toThrow('hanya untuk SMK');
    await expect(layanan('SMKTR', { db: tabel() }).buatBerlaku({ ...dto, tingkat: '10', program_keahlian: 'TKR' }, aktor)).resolves.toBeDefined();
  });

  it('kurikulum tidak ada = 422, tahun ajaran tidak ada = 404', async () => {
    const tanpaKur = layanan('SD', { db: tabel(), yayasan: { kurikulum: { findUnique: async () => null, findMany: async () => [] } } });
    await expect(tanpaKur.buatBerlaku(dto, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(layanan('SD', { db: tabel({ ta: null }) }).buatBerlaku(dto, aktor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('cakupan yang sama (tahun ajaran + tingkat + peminatan) = 409', async () => {
    const svc = layanan('SD', { db: tabel({ create: async () => { throw { code: 'P2002' }; } }) });
    await expect(svc.buatBerlaku(dto, aktor)).rejects.toThrow(/sudah punya kurikulum untuk tingkat/);
  });

  it('berhasil: peminatan kosong disimpan null (semua peminatan)', async () => {
    let data: Baris = {};
    const svc = layanan('SD', { db: tabel({ create: async (a) => { data = a.data; return { id: 'b-1', created_at: tgl, updated_at: tgl, ...a.data }; } }) });
    const r = await svc.buatBerlaku(dto, aktor);
    expect(data).toMatchObject({ id_tahun_ajaran: TA, tingkat: '1', program_keahlian: null, id_kurikulum: KUR });
    expect(r.message).toBe('Kurikulum berlaku ditambahkan');
  });
});

describe('PenyiapanService.ubahBerlaku', () => {
  it('berkas tidak ada = 404; ada = hanya kurikulumnya yang berubah', async () => {
    let data: Baris = {};
    const ada = layanan('SD', { db: { kurikulumBerlaku: {
      findUnique: async () => ({ id: 'b-1' }),
      update: async (a: Baris) => { data = a.data; return { id: 'b-1', id_tahun_ajaran: TA, tingkat: '1', program_keahlian: null, id_kurikulum: a.data.id_kurikulum, created_at: tgl, updated_at: tgl }; },
    } } });
    await ada.ubahBerlaku('b-1', { id_kurikulum: KUR }, aktor);
    expect(data).toEqual({ id_kurikulum: KUR });
    const tidak = layanan('SD', { db: { kurikulumBerlaku: { findUnique: async () => null } } });
    await expect(tidak.ubahBerlaku('b-x', { id_kurikulum: KUR }, aktor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('menyinkronkan rombel yang aman diubah dan melewati rombel yang sudah memiliki rapor/terkunci', async () => {
    const dieksekusi: string[] = [];
    const svc = layanan('SMKTR', {
      yayasan: { kurikulum: { findUnique: async () => ({ id: KUR, jenis_penilaian: 'K13' }), findMany: async () => [{ id: KUR, kode: 'K13', nama: 'Kurikulum 2013' }] } },
      db: {
        kurikulumBerlaku: {
          findUnique: async () => ({ id: 'b-1' }),
          update: async (a: Baris) => ({ id: 'b-1', id_tahun_ajaran: TA, tingkat: '10', program_keahlian: null, id_kurikulum: a.data.id_kurikulum, created_at: tgl, updated_at: tgl }),
        },
        $queryRaw: async () => [
          { id: 'r-1', boleh_ubah: true },
          { id: 'r-2', boleh_ubah: true },
          { id: 'r-3', boleh_ubah: false },
        ],
        $executeRaw: async (s: TemplateStringsArray) => { dieksekusi.push(s.join('?')); return 2; },
      },
    });
    const r = await svc.ubahBerlaku('b-1', { id_kurikulum: KUR, terapkan_ke_rombel: true }, aktor);
    expect(dieksekusi.some((q) => q.includes('UPDATE rombel'))).toBe(true);
    expect(r.message).toContain('2 rombel ikut diperbarui');
    expect(r.message).toContain('1 rombel dilewati');

    // terapkan_ke_rombel = false tidak menyentuh rombel
    dieksekusi.length = 0;
    const rTidak = await svc.ubahBerlaku('b-1', { id_kurikulum: KUR, terapkan_ke_rombel: false }, aktor);
    expect(dieksekusi).toHaveLength(0);
    expect(rTidak.message).toBe('Kurikulum berlaku diperbarui');
  });
});

describe('PenyiapanService.gantiInterval (BUG-106)', () => {
  const SEM = '33333333-3333-4333-8333-333333333333';
  function tabel(o: { semester?: unknown } = {}) {
    const catatan: Baris = { dihapus: undefined, dibuat: undefined, urutan: [] };
    return {
      catatan,
      db: {
        semester: { findUnique: async () => (o.semester === undefined ? { id: SEM } : o.semester) },
        intervalPredikat: {
          deleteMany: async (a: Baris) => { catatan.dihapus = a.where; catatan.urutan.push('hapus'); },
          createMany: async (a: Baris) => { catatan.dibuat = a.data; catatan.urutan.push('buat'); },
          findMany: async () => SEED.map((s, i) => ({ id: `i-${i}`, id_semester: SEM, predikat: s.predikat, nilai_min: s.nilai_min, nilai_maks: s.nilai_maks, keterangan: null })),
        },
      },
    };
  }

  it('mengganti hanya rentang umum semester itu (tanpa mapel dan tingkat), hapus dulu baru buat, dalam satu transaksi', async () => {
    const t = tabel();
    const r = await layanan('SD', { db: t.db }).gantiInterval({ id_semester: SEM, items: SEED as never }, aktor);
    expect(t.catatan.dihapus).toEqual({ id_semester: SEM, id_mata_pelajaran: null, tingkat: null });
    expect(t.catatan.urutan).toEqual(['hapus', 'buat']);
    expect(t.catatan.dibuat).toHaveLength(4);
    expect(t.catatan.dibuat[0]).toMatchObject({ id_semester: SEM, id_mata_pelajaran: null, tingkat: null, predikat: 'A', nilai_min: 90, nilai_maks: 100 });
    expect(r.message).toBe('Rentang predikat disimpan');
  });

  it('rentang tidak sah ditolak sebelum menyentuh database (rentang lama tetap utuh)', async () => {
    const t = tabel();
    await expect(layanan('SD', { db: t.db }).gantiInterval({ id_semester: SEM, items: [item('A', 90, 100), item('D', 0, 50)] as never }, aktor)).rejects.toThrow(/celah/);
    expect(t.catatan.urutan).toEqual([]);
  });

  it('semester tidak ada = 404 tanpa menghapus apa pun', async () => {
    const t = tabel({ semester: null });
    await expect(layanan('SD', { db: t.db }).gantiInterval({ id_semester: SEM, items: SEED as never }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    expect(t.catatan.urutan).toEqual([]);
  });
});

describe('PenyiapanService.listInterval', () => {
  it('hanya rentang umum semester itu, urut nilai tertinggi, nilai berupa angka', async () => {
    let where: Baris = {};
    let urut: Baris = {};
    const svc = layanan('SD', { db: { intervalPredikat: { findMany: async (a: Baris) => {
      where = a.where; urut = a.orderBy;
      return [{ id: 'i-1', id_semester: 'sem', predikat: 'A', nilai_min: '90.00', nilai_maks: '100.00', keterangan: 'Sangat baik' }];
    } } } });
    const r = await svc.listInterval({ id_semester: 'sem' });
    expect(where).toEqual({ id_semester: 'sem', id_mata_pelajaran: null, tingkat: null });
    expect(urut).toEqual({ nilai_min: 'desc' });
    expect(r.data[0]).toMatchObject({ nilai_min: 90, nilai_maks: 100 });
  });
});
