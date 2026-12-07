import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthUser } from '../../common/guards/access';
import type { Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { hariIniWib, hitungHariTerlambat, PerpustakaanService } from './perpustakaan.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;

const ID_KAT = '11111111-1111-4111-8111-111111111111';
const ID_BUKU = '22222222-2222-4222-8222-222222222222';
const ID_EKS = '33333333-3333-4333-8333-333333333333';
const ID_PINJAM = '44444444-4444-4444-8444-444444444444';
const ID_USER = '55555555-5555-4555-8555-555555555555';
const ID_UNIT = '66666666-6666-4666-8666-666666666666';
const WAKTU = new Date('2026-11-29T05:00:00.000Z');
const HARI_INI = hariIniWib();
const TIGA_HARI_LALU = new Date(HARI_INI.getTime() - 3 * 86_400_000);
const TUJUH_HARI_LAGI = new Date(HARI_INI.getTime() + 7 * 86_400_000);

const uPustakawan: AuthUser = { sub: 'u-pus', jenjang: [], roles: [{ role: 'PUSTAKAWAN', jenjang: null }] };
const aktor: Aktor = { id: 'u-pus', roles: ['PUSTAKAWAN'] };

function barisPeminjaman(o: Baris = {}): Baris {
  return {
    id: ID_PINJAM,
    id_peminjam: ID_USER,
    id_unit_jenjang: ID_UNIT,
    id_eksemplar: ID_EKS,
    id_petugas_pinjam: 'u-pus',
    id_petugas_kembali: null,
    tgl_pinjam: TIGA_HARI_LALU,
    tgl_wajib_kembali: TUJUH_HARI_LAGI,
    tgl_kembali: null,
    status_peminjaman: 'DIPINJAM',
    denda: 0,
    catatan: null,
    created_at: WAKTU,
    updated_at: WAKTU,
    peminjam: { nama_lengkap: 'Siswa Sintetis', username: 'siswa.smp' },
    unit_jenjang: { kode_jenjang: 'SMP' },
    eksemplar: { kode_eksemplar: 'BK-001-A', buku: { id: ID_BUKU, judul: 'Matematika SMP' } },
    petugas_pinjam: { nama_lengkap: 'Pustakawan 1' },
    petugas_kembali: null,
    ...o,
  };
}

interface OpsiMock {
  kategori?: Baris | null;
  buku?: Baris | null;
  eksemplar?: Baris | null;
  eksemplarLock?: Baris[];
  peminjamanLock?: Baris[];
  peminjamanAktif?: Baris[];
  user?: Baris | null;
  users?: Baris[];
}

function buatMock(o: OpsiMock = {}) {
  const panggilan: Baris = { create: [], update: [], deleted: [] };
  const tx = {
    kategoriBuku: {
      count: async () => 2,
      findMany: async () => [{ id: ID_KAT, kode_kategori: 'IPA', nama_kategori: 'Sains', created_at: WAKTU, _count: { buku: 3 } }],
      findUnique: async () => (o.kategori === undefined ? { id: ID_KAT, kode_kategori: 'IPA', nama_kategori: 'Sains', _count: { buku: 0 } } : o.kategori),
      create: async (a: Baris) => {
        panggilan.create.push(a);
        return { id: ID_KAT, ...a.data, created_at: WAKTU };
      },
      delete: async (a: Baris) => {
        panggilan.deleted.push(a);
        return {};
      },
    },
    buku: {
      count: async () => 5,
      aggregate: async () => ({ _sum: { jumlah_eksemplar: 12, jumlah_tersedia: 9 } }),
      findUnique: async () => (o.buku === undefined ? { id: ID_BUKU } : o.buku),
      create: async (a: Baris) => {
        panggilan.create.push(a);
        return {
          id: ID_BUKU,
          ...a.data,
          jumlah_eksemplar: 0,
          jumlah_tersedia: 0,
          foto_url: null,
          created_at: WAKTU,
          updated_at: WAKTU,
          kategori: { kode_kategori: 'IPA', nama_kategori: 'Sains' },
        };
      },
    },
    eksemplarBuku: {
      findUnique: async () => (o.eksemplar === undefined ? null : o.eksemplar),
      create: async (a: Baris) => {
        panggilan.create.push(a);
        return { id: ID_EKS, ...a.data, created_at: WAKTU, updated_at: WAKTU };
      },
      update: async (a: Baris) => {
        panggilan.update.push(a);
        return { id: ID_EKS, id_buku: ID_BUKU, kode_eksemplar: 'BK-001-A', kondisi: 'BAIK', status: 'TERSEDIA', created_at: WAKTU, updated_at: WAKTU, ...a.data };
      },
    },
    peminjaman: {
      count: async () => 3,
      findMany: async () => o.peminjamanAktif ?? [],
      create: async (a: Baris) => {
        panggilan.create.push(a);
        return barisPeminjaman(a.data);
      },
      update: async (a: Baris) => {
        panggilan.update.push(a);
        return barisPeminjaman({ tgl_wajib_kembali: TIGA_HARI_LALU, ...a.data });
      },
    },
    user: {
      findFirst: async () =>
        o.user === undefined
          ? { id: ID_USER, nama_lengkap: 'Siswa Sintetis', is_active: true, user_jenjang_access: [{ id_unit_jenjang: ID_UNIT }] }
          : o.user,
      findMany: async () =>
        o.users ?? [
          {
            id: ID_USER,
            username: 'guru.lintas',
            nama_lengkap: 'Heri Gunawan',
            user_jenjang_access: [{ unit_jenjang: { kode_jenjang: 'SMP' } }, { unit_jenjang: { kode_jenjang: 'SMA' } }],
            user_roles: [{ role: { nama_role: 'GURU' } }, { role: { nama_role: 'GURU' } }],
            _count: { peminjaman_buku: 1 },
          },
        ],
    },
    unitJenjang: {
      findUnique: async () => ({ id: ID_UNIT }),
    },
    $queryRaw: async () => {
      if (o.peminjamanLock !== undefined) return o.peminjamanLock;
      return o.eksemplarLock ?? [{ id: ID_EKS, status: 'TERSEDIA', kode_eksemplar: 'BK-001-A' }];
    },
  };

  const tenant = {
    yayasan: tx,
    transaksiYayasan: async (_aktor: Aktor, fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as TenantPrisma;

  return { service: new PerpustakaanService(tenant), panggilan };
}

describe('PerpustakaanService (S2 / F3-04)', () => {
  it('hitungHariTerlambat menghitung selisih hari UTC secara akurat', () => {
    expect(hitungHariTerlambat(new Date('2026-11-20T00:00:00Z'), new Date('2026-11-20T00:00:00Z'))).toBe(0);
    expect(hitungHariTerlambat(new Date('2026-11-25T00:00:00Z'), new Date('2026-11-20T00:00:00Z'))).toBe(0);
    expect(hitungHariTerlambat(new Date('2026-11-20T00:00:00Z'), new Date('2026-11-23T00:00:00Z'))).toBe(3);
  });

  it('hapusKategori menolak 409 bila masih dipakai buku', async () => {
    await expect(
      buatMock({ kategori: { id: ID_KAT, _count: { buku: 2 } } }).service.hapusKategori(ID_KAT, aktor),
    ).rejects.toThrow(ConflictException);
  });

  it('pinjam: mengunci eksemplar FOR UPDATE, menolak 409 bila sudah DIPINJAM, dan mencatat peminjaman', async () => {
    await expect(buatMock().service.pinjam({ id_peminjam: ID_USER }, uPustakawan, aktor)).rejects.toThrow(BadRequestException);

    await expect(
      buatMock({ eksemplarLock: [{ id: ID_EKS, status: 'DIPINJAM', kode_eksemplar: 'BK-001-A' }] }).service.pinjam(
        { id_peminjam: ID_USER, id_eksemplar: ID_EKS },
        uPustakawan,
        aktor,
      ),
    ).rejects.toThrow(ConflictException);

    await expect(
      buatMock({ user: { id: ID_USER, is_active: false, user_jenjang_access: [] } }).service.pinjam(
        { id_peminjam: ID_USER, id_eksemplar: ID_EKS },
        uPustakawan,
        aktor,
      ),
    ).rejects.toThrow(UnprocessableEntityException);

    const m = buatMock();
    const res = await m.service.pinjam({ id_peminjam: ID_USER, kode_eksemplar: 'BK-001-A' }, uPustakawan, aktor);
    expect(m.panggilan.update[0]).toEqual({ where: { id: ID_EKS }, data: { status: 'DIPINJAM' } });
    expect(res.data.status_peminjaman).toBe('DIPINJAM');
    expect(res.data.kode_jenjang).toBe('SMP');
  });

  it('kembali: menghitung denda keterlambatan (3 hari x Rp 1.000), mengubah status eksemplar, dan menolak 409 bila sudah kembali', async () => {
    await expect(
      buatMock({ peminjamanLock: [] }).service.kembali(ID_PINJAM, {}, uPustakawan, aktor),
    ).rejects.toThrow(NotFoundException);

    await expect(
      buatMock({
        peminjamanLock: [{ id: ID_PINJAM, id_eksemplar: ID_EKS, tgl_wajib_kembali: TIGA_HARI_LALU, status_peminjaman: 'DIKEMBALIKAN' }],
      }).service.kembali(ID_PINJAM, {}, uPustakawan, aktor),
    ).rejects.toThrow(ConflictException);

    const m = buatMock({
      peminjamanLock: [{ id: ID_PINJAM, id_eksemplar: ID_EKS, tgl_wajib_kembali: TIGA_HARI_LALU, status_peminjaman: 'DIPINJAM' }],
    });
    const res = await m.service.kembali(ID_PINJAM, { kondisi: 'BAIK' }, uPustakawan, aktor);
    expect(m.panggilan.update[0]).toEqual({ where: { id: ID_EKS }, data: { status: 'TERSEDIA', kondisi: 'BAIK' } });
    expect(m.panggilan.update[1].data.denda).toBe(3000);
    expect(res.data.denda).toBe(3000);
    expect(res.data.hari_terlambat).toBe(3);

    // Bila buku dikembalikan HILANG, status eksemplar & peminjaman menjadi HILANG
    const mHilang = buatMock({
      peminjamanLock: [{ id: ID_PINJAM, id_eksemplar: ID_EKS, tgl_wajib_kembali: TUJUH_HARI_LAGI, status_peminjaman: 'DIPINJAM' }],
    });
    await mHilang.service.kembali(ID_PINJAM, { kondisi: 'HILANG' }, uPustakawan, aktor);
    expect(mHilang.panggilan.update[0]).toEqual({ where: { id: ID_EKS }, data: { status: 'HILANG', kondisi: 'HILANG' } });
    expect(mHilang.panggilan.update[1].data.status_peminjaman).toBe('HILANG');
  });

  it('bebasPustaka: mengembalikan true jika tidak ada pinjaman aktif dan false + estimasi denda jika ada pinjaman terlambat', async () => {
    const bebas = await buatMock({ peminjamanAktif: [] }).service.bebasPustaka(ID_USER);
    expect(bebas.data).toMatchObject({ bebas_pustaka: true, pinjaman_aktif: 0, pinjaman_terlambat: 0, total_estimasi_denda: 0 });

    const belum = await buatMock({ peminjamanAktif: [{ tgl_wajib_kembali: TIGA_HARI_LALU }] }).service.bebasPustaka(ID_USER);
    expect(belum.data).toMatchObject({ bebas_pustaka: false, pinjaman_aktif: 1, pinjaman_terlambat: 1, total_estimasi_denda: 3000 });
  });

  it('ubahEksemplar menolak 409 jika eksemplar sedang DIPINJAM', async () => {
    await expect(
      buatMock({ eksemplar: { id: ID_EKS, status: 'DIPINJAM', kondisi: 'BAIK' } }).service.ubahEksemplar(ID_EKS, { kondisi: 'RUSAK_RINGAN' }, aktor),
    ).rejects.toThrow(ConflictException);
  });

  it('daftarPeminjam: mengembalikan kandidat peminjam lintas jenjang dengan role unik dan jumlah pinjaman aktif', async () => {
    const res = await buatMock().service.daftarPeminjam({ q: 'Heri', limit: 10 });
    expect(res.data).toEqual([
      {
        id_user: ID_USER,
        username: 'guru.lintas',
        nama_lengkap: 'Heri Gunawan',
        kode_jenjang: 'SMP',
        jenjang_akses: ['SMP', 'SMA'],
        roles: ['GURU'],
        pinjaman_aktif: 1,
      },
    ]);
  });

  it('kembali menolak 409 jika tgl_kembali sudah terisi, dan daftarPeminjaman menormalkan status sudah kembali', async () => {
    await expect(
      buatMock({
        peminjamanLock: [
          { id: ID_PINJAM, id_eksemplar: ID_EKS, tgl_wajib_kembali: TIGA_HARI_LALU, tgl_kembali: HARI_INI, status_peminjaman: 'TERLAMBAT' },
        ],
      }).service.kembali(ID_PINJAM, {}, uPustakawan, aktor),
    ).rejects.toThrow(ConflictException);

    const m = buatMock({
      peminjamanAktif: [barisPeminjaman({ tgl_wajib_kembali: TIGA_HARI_LALU, tgl_kembali: HARI_INI, status_peminjaman: 'TERLAMBAT', denda: 3000 })],
    });
    const list = await m.service.daftarPeminjaman({});
    expect(list.data[0]).toMatchObject({ status_peminjaman: 'DIKEMBALIKAN', terlambat: false, denda: 3000, estimasi_denda: 3000 });
  });

  it('peminjamanSaya (ROLE-01 / AUD-13): menolak PUSTAKAWAN murni, DEVELOPER, dan roles kosong dengan 403; mengizinkan SISWA dan PUSTAKAWAN+GURU', async () => {
    const svc = buatMock().service;
    await expect(svc.peminjamanSaya({}, uPustakawan)).rejects.toThrow(ForbiddenException);
    await expect(svc.peminjamanSaya({}, { sub: 'u-dev', jenjang: [], roles: [{ role: 'DEVELOPER', jenjang: null }] })).rejects.toThrow(ForbiddenException);
    await expect(svc.peminjamanSaya({}, { sub: 'u-empty', jenjang: [], roles: [] })).rejects.toThrow(ForbiddenException);

    const siswaOk = await svc.peminjamanSaya({}, { sub: 'u-sis', jenjang: ['SMP'], roles: [{ role: 'SISWA', jenjang: 'SMP' }] });
    expect(siswaOk.data).toEqual([]);

    const multiRoleOk = await svc.peminjamanSaya({}, {
      sub: 'u-multi',
      jenjang: ['SMP'],
      roles: [{ role: 'PUSTAKAWAN', jenjang: null }, { role: 'GURU', jenjang: 'SMP' }],
    });
    expect(multiRoleOk.data).toEqual([]);
  });
});
