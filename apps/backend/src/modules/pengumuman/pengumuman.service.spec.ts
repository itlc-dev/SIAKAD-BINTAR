import { BadRequestException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import type { AuthUser } from '../../common/guards/access';
import type { PrismaManager } from '../../prisma/prisma-manager.service';
import type { Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { PengumumanService } from './pengumuman.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;

const ID_1 = '11111111-1111-4111-8111-111111111111';
const ID_ROMBEL_A = '22222222-2222-4222-8222-222222222222';
const ID_ROMBEL_B = '33333333-3333-4333-8333-333333333333';
const WAKTU = new Date('2026-11-29T01:00:00.000Z');
const MASA_DEPAN = new Date(Date.now() + 86_400_000 * 7);
const MASA_LALU = new Date('2020-01-01T00:00:00.000Z');

const uSa: AuthUser = { sub: 'u-sa', jenjang: ['SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM'], roles: [{ role: 'SUPER_ADMIN', jenjang: null }] };
const uYayasan: AuthUser = { sub: 'u-yay', jenjang: [], roles: [{ role: 'YAYASAN', jenjang: null }] };
const uAdminSmp: AuthUser = { sub: 'u-aj', jenjang: ['SMP'], roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SMP' }] };
const uGuruSmp: AuthUser = { sub: 'u-gm', jenjang: ['SMP'], roles: [{ role: 'GURU', jenjang: 'SMP' }] };
const uSiswaSmp: AuthUser = { sub: 'u-sis', jenjang: ['SMP'], roles: [{ role: 'SISWA', jenjang: 'SMP' }] };
const aktorDari = (u: AuthUser): Aktor => ({ id: u.sub, roles: u.roles.map((r) => r.role) });

function buatBaris(o: Baris = {}): Baris {
  return {
    id: ID_1,
    judul: 'Jadwal Libur Semester',
    isi: 'Libur semester dimulai pekan depan.',
    kategori: 'AKADEMIK',
    target_peran: 'SEMUA',
    kode_jenjang: 'SMP',
    id_rombel: null,
    disematkan: true,
    status: 'TERBIT',
    dipublikasikan_pada: WAKTU,
    kedaluwarsa_pada: MASA_DEPAN,
    dibuat_oleh: 'u-aj',
    created_at: WAKTU,
    updated_at: WAKTU,
    pembuat: { nama_lengkap: 'Admin SMP' },
    ...o,
  };
}

interface OpsiMock {
  rows?: Baris[];
  row?: Baris | null;
  rombelAda?: boolean;
  rombelSiswa?: string[];
}

function buatMock(o: OpsiMock = {}) {
  const panggilan: Baris = { findMany: [], create: [], update: [], deleted: [] };
  const tx = {
    pengumuman: {
      findMany: async (a: Baris) => {
        panggilan.findMany.push(a);
        return o.rows ?? [buatBaris()];
      },
      count: async () => (o.rows ?? [buatBaris()]).length,
      findUnique: async () => (o.row === undefined ? buatBaris() : o.row),
      create: async (a: Baris) => {
        panggilan.create.push(a);
        return buatBaris(a.data);
      },
      update: async (a: Baris) => {
        panggilan.update.push(a);
        return buatBaris({ ...(o.row ?? {}), ...a.data });
      },
      delete: async (a: Baris) => {
        panggilan.deleted.push(a);
        return buatBaris();
      },
    },
  };

  const tenant = {
    yayasan: tx,
    transaksiYayasan: async (_aktor: Aktor, fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as TenantPrisma;

  const manager = {
    jenjang: (_j: Jenjang) => ({
      rombel: {
        findUnique: async () => (o.rombelAda === false ? null : { id: ID_ROMBEL_A }),
        findMany: async () => [{ id: ID_ROMBEL_A, nama_rombel: '7-A' }],
      },
      siswa: {
        findFirst: async () => ({ id: 's-1' }),
      },
      penempatanSiswa: {
        findMany: async () => (o.rombelSiswa ?? [ID_ROMBEL_A]).map((id_rombel) => ({ id_rombel })),
      },
    }),
  } as unknown as PrismaManager;

  return { service: new PengumumanService(tenant, manager), panggilan };
}

describe('PengumumanService (F5-21 / N10)', () => {
  it('list: siswa hanya melihat TERBIT, belum kedaluwarsa, target SEMUA/SISWA, jenjang miliknya, dan rombel aktifnya', async () => {
    const { service, panggilan } = buatMock({ rows: [buatBaris({ id_rombel: ID_ROMBEL_A })], rombelSiswa: [ID_ROMBEL_A] });
    const res = await service.list({ status: 'DRAFT', kelola: true }, uSiswaSmp);

    expect(res.data[0].nama_rombel).toBe('7-A');
    const and = panggilan.findMany[0].where.AND as Baris[];
    expect(and).toContainEqual({ status: 'TERBIT' });
    expect(and).toContainEqual({ target_peran: { in: ['SEMUA', 'SISWA'] } });
    expect(and).toContainEqual({ OR: [{ id_rombel: null }, { id_rombel: { in: [ID_ROMBEL_A] } }] });
    expect(and).toContainEqual({ OR: [{ kode_jenjang: null }, { kode_jenjang: { in: ['SMP'] } }] });
  });

  it('list: menolak filter jenjang di luar hak user (403); mode kelola pengelola unit dibatasi ke jenjangnya', async () => {
    await expect(buatMock().service.list({ jenjang: 'SMA' }, uSiswaSmp)).rejects.toThrow(ForbiddenException);

    const m = buatMock();
    await m.service.list({ kelola: true, status: 'DRAFT' }, uAdminSmp);
    const and = m.panggilan.findMany[0].where.AND as Baris[];
    expect(and).toContainEqual({ status: 'DRAFT' });
    expect(and).toContainEqual({ kode_jenjang: { in: ['SMP'] } });
  });

  it('detail: menolak DRAFT, kedaluwarsa, beda target peran, dan beda rombel untuk pembaca biasa', async () => {
    await expect(buatMock({ row: null }).service.detail(ID_1, uSa)).rejects.toThrow(NotFoundException);
    await expect(buatMock({ row: buatBaris({ status: 'DRAFT' }) }).service.detail(ID_1, uSiswaSmp)).rejects.toThrow(ForbiddenException);
    await expect(buatMock({ row: buatBaris({ kedaluwarsa_pada: MASA_LALU }) }).service.detail(ID_1, uSiswaSmp)).rejects.toThrow(ForbiddenException);
    await expect(buatMock({ row: buatBaris({ target_peran: 'GURU' }) }).service.detail(ID_1, uSiswaSmp)).rejects.toThrow(ForbiddenException);
    await expect(buatMock({ row: buatBaris({ id_rombel: ID_ROMBEL_B }), rombelSiswa: [ID_ROMBEL_A] }).service.detail(ID_1, uSiswaSmp)).rejects.toThrow(
      ForbiddenException,
    );

    // Guru melihat pengumuman bertarget GURU
    const resGuru = await buatMock({ row: buatBaris({ target_peran: 'GURU' }) }).service.detail(ID_1, uGuruSmp);
    expect(resGuru.data.target_peran).toBe('GURU');
  });

  it('buat: hanya SUPER_ADMIN boleh membuat pengumuman tingkat yayasan (kode_jenjang=null); memvalidasi rombel & kedaluwarsa', async () => {
    await expect(
      buatMock().service.buat({ judul: 'Info Yayasan', isi: 'Isi pengumuman yayasan' }, uAdminSmp, aktorDari(uAdminSmp)),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      buatMock().service.buat({ judul: 'Info SMA', isi: 'Bukan unit SMP', kode_jenjang: 'SMA' }, uAdminSmp, aktorDari(uAdminSmp)),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      buatMock().service.buat({ judul: 'Info Rombel', isi: 'Tanpa jenjang', id_rombel: ID_ROMBEL_A }, uSa, aktorDari(uSa)),
    ).rejects.toThrow(UnprocessableEntityException);

    await expect(
      buatMock({ rombelAda: false }).service.buat(
        { judul: 'Info Rombel', isi: 'Rombel tidak ada', kode_jenjang: 'SMP', id_rombel: ID_ROMBEL_A },
        uAdminSmp,
        aktorDari(uAdminSmp),
      ),
    ).rejects.toThrow(UnprocessableEntityException);

    await expect(
      buatMock().service.buat(
        { judul: 'Sudah Lewat', isi: 'Kedaluwarsa lampau', kode_jenjang: 'SMP', kedaluwarsa_pada: MASA_LALU.toISOString() },
        uAdminSmp,
        aktorDari(uAdminSmp),
      ),
    ).rejects.toThrow(UnprocessableEntityException);

    const m = buatMock();
    const res = await m.service.buat(
      { judul: 'Pengumuman Rombel 7A', isi: 'Bawa perlengkapan praktik', kode_jenjang: 'SMP', id_rombel: ID_ROMBEL_A, disematkan: true },
      uAdminSmp,
      aktorDari(uAdminSmp),
    );
    expect(m.panggilan.create[0].data.dipublikasikan_pada).toBeInstanceOf(Date);
    expect(res.data.nama_rombel).toBe('7-A');
  });

  it('ubah & hapus: menolak payload kosong (400), menolak jenjang lain (403), dan mengisi dipublikasikan_pada saat DRAFT -> TERBIT', async () => {
    await expect(buatMock().service.ubah(ID_1, {}, uAdminSmp, aktorDari(uAdminSmp))).rejects.toThrow(BadRequestException);
    await expect(buatMock({ row: buatBaris({ kode_jenjang: null }) }).service.hapus(ID_1, uAdminSmp, aktorDari(uAdminSmp))).rejects.toThrow(
      ForbiddenException,
    );

    const m = buatMock({ row: buatBaris({ status: 'DRAFT', dipublikasikan_pada: null }) });
    await m.service.ubah(ID_1, { status: 'TERBIT' }, uAdminSmp, aktorDari(uAdminSmp));
    expect(m.panggilan.update[0].data.dipublikasikan_pada).toBeInstanceOf(Date);

    await m.service.hapus(ID_1, uAdminSmp, aktorDari(uAdminSmp));
    expect(m.panggilan.deleted).toHaveLength(1);
  });

  it('YAYASAN dapat membaca pengumuman lintas jenjang dan mengelola pengumuman tingkat yayasan (kode_jenjang=null), tetapi ditolak 403 untuk unit tertentu', async () => {
    const mBaca = buatMock({ row: buatBaris({ kode_jenjang: 'SMP' }) });
    const det = await mBaca.service.detail(ID_1, uYayasan);
    expect(det.data.kode_jenjang).toBe('SMP');

    const mKelola = buatMock();
    await mKelola.service.list({ kelola: true }, uYayasan);
    expect(mKelola.panggilan.findMany[0].where.AND).toContainEqual({ kode_jenjang: null });

    const dibuat = await buatMock().service.buat({ judul: 'Info Yayasan', isi: 'Pengumuman resmi yayasan' }, uYayasan, aktorDari(uYayasan));
    expect(dibuat.data.kode_jenjang).toBeNull();

    await expect(
      buatMock().service.buat({ judul: 'Info SMP', isi: 'Bukan milik yayasan', kode_jenjang: 'SMP' }, uYayasan, aktorDari(uYayasan)),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      buatMock({ row: buatBaris({ kode_jenjang: 'SMP' }) }).service.hapus(ID_1, uYayasan, aktorDari(uYayasan)),
    ).rejects.toThrow(ForbiddenException);
  });
});
