import { ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import type { AuthUser } from '../../common/guards/access';
import type { PrismaManager } from '../../prisma/prisma-manager.service';
import type { Aktor, TenantPrisma } from '../../prisma/tenant-prisma.service';
import { PengaduanService } from './pengaduan.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;

const ID_PENGADUAN = '11111111-1111-4111-8111-111111111111';
const ID_PELAPOR = '22222222-2222-4222-8222-222222222222';
const ID_PELAPOR_LAIN = '33333333-3333-4333-8333-333333333333';
const ID_BK = '44444444-4444-4444-8444-444444444444';
const ID_ADMIN = '55555555-5555-4555-8555-555555555555';
const ID_SA = '66666666-6666-4666-8666-666666666666';
const ID_YAYASAN = '88888888-8888-4888-8888-888888888888';
const ID_GURU = '77777777-7777-4777-8777-777777777777';

const WAKTU_1 = new Date('2026-11-28T08:00:00.000Z');
const WAKTU_2 = new Date('2026-11-28T09:00:00.000Z');

const uSiswa: AuthUser = { sub: ID_PELAPOR, jenjang: ['SMP'], roles: [{ role: 'SISWA', jenjang: 'SMP' }] };
const uSiswaLain: AuthUser = { sub: ID_PELAPOR_LAIN, jenjang: ['SMP'], roles: [{ role: 'SISWA', jenjang: 'SMP' }] };
const uBk: AuthUser = { sub: ID_BK, jenjang: ['SMP'], roles: [{ role: 'GURU_BK', jenjang: 'SMP' }] };
const uAdmin: AuthUser = { sub: ID_ADMIN, jenjang: ['SMP'], roles: [{ role: 'ADMIN_JENJANG', jenjang: 'SMP' }] };
const uSa: AuthUser = { sub: ID_SA, jenjang: ['SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM'], roles: [{ role: 'SUPER_ADMIN', jenjang: null }] };
const uYayasan: AuthUser = { sub: ID_YAYASAN, jenjang: [], roles: [{ role: 'YAYASAN', jenjang: null }] };

const aktorDari = (u: AuthUser): Aktor => ({ id: u.sub, roles: u.roles.map((r) => r.role) });

function buatBaris(override: Baris = {}): Baris {
  return {
    id: ID_PENGADUAN,
    id_pelapor: ID_PELAPOR,
    id_penanganan: null,
    jenis_pengaduan: 'PERUNDUNGAN',
    tujuan_pengaduan: 'BK',
    subjek: 'Laporan kondisi kelas',
    isi_pengaduan: 'Mohon pendampingan guru BK di kelas 7A.',
    prioritas: 'NORMAL',
    status: 'BARU',
    is_anonim: false,
    created_at: WAKTU_1,
    updated_at: WAKTU_1,
    penanganan: null,
    pengaduan_respon: [],
    ...override,
  };
}

interface OpsiMock {
  jenjang?: Jenjang;
  findMany?: Baris[];
  count?: number;
  findUnique?: Baris | null;
  create?: Baris;
  update?: Baris;
  responCreate?: Baris;
  guru?: Baris | null;
  users?: Array<{ id: string; nama_lengkap: string }>;
  perJenjang?: Partial<Record<Jenjang, { rows: Baris[]; count: number }>>;
}

function buatMock(o: OpsiMock = {}) {
  const panggilan: Baris = {
    create: [],
    findMany: [],
    update: [],
    responCreate: [],
    users: [],
  };

  const tx = {
    pengaduan: {
      create: async (a: Baris) => {
        panggilan.create.push(a);
        return o.create ?? buatBaris(a.data);
      },
      findUnique: async (a: Baris) => {
        panggilan.findUnique = a;
        return o.findUnique === undefined ? buatBaris() : o.findUnique;
      },
      findMany: async (a: Baris) => {
        panggilan.findMany.push(a);
        return o.findMany ?? [];
      },
      count: async (a: Baris) => {
        panggilan.count = a;
        return o.count ?? (o.findMany?.length ?? 0);
      },
      update: async (a: Baris) => {
        panggilan.update.push(a);
        return o.update ?? buatBaris(a.data);
      },
    },
    pengaduanRespon: {
      create: async (a: Baris) => {
        panggilan.responCreate.push(a);
        return (
          o.responCreate ?? {
            id: 'r-1',
            id_pengaduan: a.data.id_pengaduan,
            id_responder: a.data.id_responder,
            isi_respon: a.data.isi_respon,
            tipe_respon: a.data.tipe_respon,
            created_at: WAKTU_1,
          }
        );
      },
    },
    guru: {
      findFirst: async (a: Baris) => {
        panggilan.guru = a;
        return o.guru === undefined ? null : o.guru;
      },
    },
  };

  const defaultUsers = [
    { id: ID_PELAPOR, nama_lengkap: 'Siswa Sintetis' },
    { id: ID_BK, nama_lengkap: 'Ibu BK Sintetis' },
    { id: ID_ADMIN, nama_lengkap: 'Admin Sintetis' },
    { id: ID_SA, nama_lengkap: 'Super Admin' },
    { id: ID_YAYASAN, nama_lengkap: 'Pengurus Yayasan' },
  ];

  const tenant = {
    jenjang: o.jenjang ?? 'SMP',
    db: tx,
    yayasan: {
      user: {
        findMany: async (a: Baris) => {
          panggilan.users.push(a);
          return o.users ?? defaultUsers;
        },
      },
    },
    transaksi: async (_aktor: Aktor, fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
    transaksiUntuk: async (_j: Jenjang, _aktor: Aktor, fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as TenantPrisma;

  const manager = {
    jenjang: (j: Jenjang) => ({
      pengaduan: {
        findMany: async () => o.perJenjang?.[j]?.rows ?? [],
        count: async () => o.perJenjang?.[j]?.count ?? 0,
        findUnique: tx.pengaduan.findUnique,
      },
    }),
  } as unknown as PrismaManager;

  return { service: new PengaduanService(tenant, manager), panggilan };
}

describe('PengaduanService (F4-03 / N8)', () => {
  it('buat: menyimpan pengaduan dengan id_pelapor dari JWT dan tetap menampilkan identitas ke pembuat walau is_anonim=true', async () => {
    const { service, panggilan } = buatMock({ create: buatBaris({ is_anonim: true }) });

    const res = await service.buat(
      {
        jenis_pengaduan: 'PERUNDUNGAN',
        tujuan_pengaduan: 'BK',
        subjek: 'Laporan kondisi kelas',
        isi_pengaduan: 'Mohon pendampingan guru BK di kelas 7A.',
        is_anonim: true,
      },
      uSiswa,
      aktorDari(uSiswa),
    );

    expect(panggilan.create[0].data).toMatchObject({
      id_pelapor: ID_PELAPOR,
      is_anonim: true,
      prioritas: 'NORMAL',
      status: 'BARU',
    });
    expect(res.data.jenjang).toBe('SMP');
    expect(res.data.is_anonim).toBe(true);
    expect(res.data.id_pelapor).toBe(ID_PELAPOR);
    expect(res.data.nama_pelapor).toBe('Siswa Sintetis');
  });

  it('saya: menampilkan pengaduan anonim milik pelapor dan hanya menghitung respon BALASAN (bukan INTERNAL/ESKALASI)', async () => {
    const { service } = buatMock({
      findMany: [
        buatBaris({
          is_anonim: true,
          pengaduan_respon: [{ tipe_respon: 'BALASAN' }, { tipe_respon: 'INTERNAL' }, { tipe_respon: 'ESKALASI' }],
        }),
      ],
      count: 1,
    });

    const res = await service.saya({}, uSiswa);
    expect(res.data).toHaveLength(1);
    expect(res.data[0].id_pelapor).toBe(ID_PELAPOR);
    expect(res.data[0].jumlah_respon).toBe(1);
    expect(res.data[0].sudah_dieskalasi).toBe(true);
  });

  it('daftar: menyamarkan id_pelapor & nama_pelapor menjadi null saat is_anonim=true dan tidak meng-query user anonim', async () => {
    const { service, panggilan } = buatMock({
      findMany: [
        buatBaris({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', is_anonim: true, id_pelapor: ID_PELAPOR }),
        buatBaris({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', is_anonim: false, id_pelapor: ID_PELAPOR_LAIN }),
      ],
      count: 2,
      users: [{ id: ID_PELAPOR_LAIN, nama_lengkap: 'Siswa Terbuka' }],
    });

    const res = await service.daftar({}, uBk);

    expect(panggilan.users[0]).toEqual({
      where: { id: { in: [ID_PELAPOR_LAIN] } },
      select: { id: true, nama_lengkap: true },
    });
    expect(res.data[0].id_pelapor).toBeNull();
    expect(res.data[0].nama_pelapor).toBeNull();
    expect(res.data[1].id_pelapor).toBe(ID_PELAPOR_LAIN);
    expect(res.data[1].nama_pelapor).toBe('Siswa Terbuka');
  });

  it('daftar: GURU_BK dibatasi tujuan BK (+ eskalasi sendiri); ADMIN_JENJANG diblokir dari pengaduan langsung ke YAYASAN', async () => {
    const { service, panggilan } = buatMock({ findMany: [], count: 0 });

    await service.daftar({}, uBk);
    expect(panggilan.findMany[0].where).toEqual({
      AND: [
        {
          OR: [
            { tujuan_pengaduan: 'BK' },
            { tujuan_pengaduan: 'YAYASAN', pengaduan_respon: { some: { tipe_respon: 'ESKALASI', id_responder: ID_BK } } },
          ],
        },
      ],
    });

    await service.daftar({}, uAdmin);
    expect(panggilan.findMany[1].where).toEqual({
      AND: [
        {
          OR: [
            { tujuan_pengaduan: { in: ['BK', 'ADMIN'] } },
            { tujuan_pengaduan: 'YAYASAN', pengaduan_respon: { some: { tipe_respon: 'ESKALASI' } } },
          ],
        },
      ],
    });
  });

  it('daftarYayasan: mengagregasi lintas 6 schema, menyertakan field jenjang (GAP-23), mengurutkan global, dan menyamarkan anonim', async () => {
    const { service } = buatMock({
      perJenjang: {
        SD: {
          rows: [buatBaris({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', tujuan_pengaduan: 'YAYASAN', is_anonim: true, created_at: WAKTU_1 })],
          count: 1,
        },
        SMKTR: {
          rows: [
            buatBaris({
              id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
              tujuan_pengaduan: 'YAYASAN',
              is_anonim: false,
              created_at: WAKTU_2,
              pengaduan_respon: [{ tipe_respon: 'ESKALASI' }],
            }),
          ],
          count: 1,
        },
      },
    });

    const res = await service.daftarYayasan({ page: 1, limit: 20 });
    expect(res.meta).toMatchObject({ page: 1, limit: 20, total: 2, total_pages: 1 });
    expect(res.data[0]).toMatchObject({
      jenjang: 'SMKTR',
      sudah_dieskalasi: true,
      id_pelapor: ID_PELAPOR,
      nama_pelapor: 'Siswa Sintetis',
    });
    expect(res.data[1]).toMatchObject({
      jenjang: 'SD',
      sudah_dieskalasi: false,
      id_pelapor: null,
      nama_pelapor: null,
    });
  });

  it('detail: siswa hanya boleh lihat miliknya dan tidak melihat catatan INTERNAL/ESKALASI', async () => {
    const { service } = buatMock({
      findUnique: buatBaris({
        is_anonim: true,
        pengaduan_respon: [
          { id: 'r-1', id_pengaduan: ID_PENGADUAN, id_responder: ID_BK, isi_respon: 'Balasan untuk siswa', tipe_respon: 'BALASAN', created_at: WAKTU_1 },
          { id: 'r-2', id_pengaduan: ID_PENGADUAN, id_responder: ID_BK, isi_respon: 'Catatan rahasia BK', tipe_respon: 'INTERNAL', created_at: WAKTU_2 },
          { id: 'r-3', id_pengaduan: ID_PENGADUAN, id_responder: ID_BK, isi_respon: 'Alasan eskalasi', tipe_respon: 'ESKALASI', created_at: WAKTU_2 },
        ],
      }),
    });

    await expect(service.detail(ID_PENGADUAN, uSiswaLain)).rejects.toThrow(ForbiddenException);

    const resSiswa = await service.detail(ID_PENGADUAN, uSiswa);
    expect(resSiswa.data.respon).toHaveLength(1);
    expect(resSiswa.data.respon[0].isi_respon).toBe('Balasan untuk siswa');
    expect(resSiswa.data.id_pelapor).toBe(ID_PELAPOR);

    const resBk = await service.detail(ID_PENGADUAN, uBk);
    expect(resBk.data.respon).toHaveLength(3);
    expect(resBk.data.id_pelapor).toBeNull();
    expect(resBk.data.nama_pelapor).toBeNull();
  });

  it('detail: memblokir BK pada tujuan ADMIN dan memblokir ADMIN_JENJANG pada pengaduan langsung ke YAYASAN', async () => {
    await expect(buatMock({ findUnique: buatBaris({ tujuan_pengaduan: 'ADMIN' }) }).service.detail(ID_PENGADUAN, uBk)).rejects.toThrow(
      ForbiddenException,
    );

    await expect(
      buatMock({ findUnique: buatBaris({ tujuan_pengaduan: 'YAYASAN', pengaduan_respon: [] }) }).service.detail(ID_PENGADUAN, uAdmin),
    ).rejects.toThrow(ForbiddenException);

    const resSa = await buatMock({
      findUnique: buatBaris({ tujuan_pengaduan: 'YAYASAN', is_anonim: true, pengaduan_respon: [] }),
    }).service.detail(ID_PENGADUAN, uSa);
    expect(resSa.data.tujuan_pengaduan).toBe('YAYASAN');
    expect(resSa.data.id_pelapor).toBeNull();
  });

  it('tambahRespon: memindahkan status BARU -> DIPROSES untuk BALASAN, tidak mengubah status untuk INTERNAL, dan menolak AJ pada YAYASAN', async () => {
    const m1 = buatMock({
      findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'BK', status: 'BARU', id_penanganan: null },
      guru: { id: ID_GURU },
    });
    const res = await m1.service.tambahRespon(ID_PENGADUAN, { isi_respon: 'Kami tindak lanjuti' }, uBk, aktorDari(uBk));
    expect(res.data.tipe_respon).toBe('BALASAN');
    expect(m1.panggilan.update[0]).toEqual({
      where: { id: ID_PENGADUAN },
      data: { status: 'DIPROSES', id_penanganan: ID_GURU },
    });

    const m2 = buatMock({
      findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'BK', status: 'BARU', id_penanganan: ID_GURU },
    });
    await m2.service.tambahRespon(ID_PENGADUAN, { isi_respon: 'Catatan internal', tipe_respon: 'INTERNAL' }, uBk, aktorDari(uBk));
    expect(m2.panggilan.update).toHaveLength(0);

    const m3 = buatMock({
      findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'YAYASAN', status: 'DIPROSES', id_penanganan: null },
    });
    await expect(m3.service.tambahRespon(ID_PENGADUAN, { isi_respon: 'Tes' }, uAdmin, aktorDari(uAdmin))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('ubahStatus: memvalidasi guru penangan (422) dan menyamarkan anonim pada respons', async () => {
    await expect(
      buatMock({ findUnique: null }).service.ubahStatus(ID_PENGADUAN, { status: 'SELESAI' }, uAdmin, aktorDari(uAdmin)),
    ).rejects.toThrow(NotFoundException);

    await expect(
      buatMock({ findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'ADMIN' }, guru: null }).service.ubahStatus(
        ID_PENGADUAN,
        { status: 'DIPROSES', id_penanganan: ID_GURU },
        uAdmin,
        aktorDari(uAdmin),
      ),
    ).rejects.toThrow(UnprocessableEntityException);

    const res = await buatMock({
      findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'ADMIN' },
      guru: { id: ID_GURU },
      update: buatBaris({ tujuan_pengaduan: 'ADMIN', status: 'SELESAI', prioritas: 'TINGGI', id_penanganan: ID_GURU, is_anonim: true }),
    }).service.ubahStatus(
      ID_PENGADUAN,
      { status: 'SELESAI', prioritas: 'TINGGI', id_penanganan: ID_GURU },
      uAdmin,
      aktorDari(uAdmin),
    );
    expect(res.data.status).toBe('SELESAI');
    expect(res.data.id_pelapor).toBeNull();
  });

  it('eskalasi: mengubah tujuan ke YAYASAN secara atomik dengan respon ESKALASI dan menolak 409 bila sudah di YAYASAN', async () => {
    await expect(
      buatMock({ findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'YAYASAN', status: 'DIPROSES' } }).service.eskalasi(
        ID_PENGADUAN,
        { alasan: 'Perlu keputusan yayasan' },
        uAdmin,
        aktorDari(uAdmin),
      ),
    ).rejects.toThrow(ConflictException);

    const m = buatMock({
      findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'BK', status: 'BARU' },
      update: buatBaris({
        tujuan_pengaduan: 'YAYASAN',
        status: 'DIPROSES',
        is_anonim: true,
        pengaduan_respon: [{ tipe_respon: 'ESKALASI' }],
      }),
    });

    const res = await m.service.eskalasi(ID_PENGADUAN, { alasan: 'Butuh tindak lanjut pengurus yayasan' }, uBk, aktorDari(uBk));
    expect(m.panggilan.responCreate[0]).toEqual({
      data: {
        id_pengaduan: ID_PENGADUAN,
        id_responder: ID_BK,
        isi_respon: 'Butuh tindak lanjut pengurus yayasan',
        tipe_respon: 'ESKALASI',
      },
    });
    expect(res.data.tujuan_pengaduan).toBe('YAYASAN');
    expect(res.data.sudah_dieskalasi).toBe(true);
    expect(res.data.id_pelapor).toBeNull();

    // SUPER_ADMIN pada pengaduan yang sudah YAYASAN juga ditolak 409 saat mencoba eskalasi lagi.
    await expect(
      buatMock({ findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'YAYASAN', status: 'BARU' } }).service.eskalasi(
        ID_PENGADUAN,
        { alasan: 'Eskalasi ganda' },
        uSa,
        aktorDari(uSa),
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('SUPER_ADMIN dapat membalas dan mengubah status pengaduan tujuan YAYASAN (langsung maupun hasil eskalasi)', async () => {
    const mRespon = buatMock({
      findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'YAYASAN', status: 'BARU', id_penanganan: null },
      guru: null,
    });
    const respon = await mRespon.service.tambahRespon(
      ID_PENGADUAN,
      { isi_respon: 'Ditindaklanjuti pengurus yayasan' },
      uSa,
      aktorDari(uSa),
    );
    expect(respon.data.tipe_respon).toBe('BALASAN');
    expect(mRespon.panggilan.update[0]).toEqual({
      where: { id: ID_PENGADUAN },
      data: { status: 'DIPROSES' },
    });

    const mStatus = buatMock({
      findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'YAYASAN' },
      update: buatBaris({
        tujuan_pengaduan: 'YAYASAN',
        status: 'SELESAI',
        prioritas: 'TINGGI',
        pengaduan_respon: [{ tipe_respon: 'ESKALASI' }, { tipe_respon: 'BALASAN' }],
      }),
    });
    const status = await mStatus.service.ubahStatus(
      ID_PENGADUAN,
      { status: 'SELESAI', prioritas: 'TINGGI' },
      uSa,
      aktorDari(uSa),
    );
    expect(status.data.tujuan_pengaduan).toBe('YAYASAN');
    expect(status.data.status).toBe('SELESAI');
    expect(status.data.sudah_dieskalasi).toBe(true);
  });

  it('YAYASAN dapat melihat, membalas, dan mengubah status pengaduan tujuan YAYASAN lewat route yayasan, namun ditolak 403 untuk tujuan BK/ADMIN', async () => {
    const det = await buatMock({
      findUnique: buatBaris({ tujuan_pengaduan: 'YAYASAN', is_anonim: true }),
    }).service.detailYayasan('SMP', ID_PENGADUAN, uYayasan);
    expect(det.data.tujuan_pengaduan).toBe('YAYASAN');
    expect(det.data.id_pelapor).toBeNull();

    await expect(
      buatMock({ findUnique: buatBaris({ tujuan_pengaduan: 'BK' }) }).service.detailYayasan('SMP', ID_PENGADUAN, uYayasan),
    ).rejects.toThrow(ForbiddenException);

    const mRespon = buatMock({ findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'YAYASAN', status: 'BARU', id_penanganan: null } });
    const resp = await mRespon.service.tambahResponYayasan('SMP', ID_PENGADUAN, { isi_respon: 'Tanggapan Yayasan' }, uYayasan, aktorDari(uYayasan));
    expect(resp.data.nama_responder).toBe('Pengurus Yayasan');

    await expect(
      buatMock({ findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'ADMIN', status: 'BARU', id_penanganan: null } }).service.tambahResponYayasan(
        'SMP',
        ID_PENGADUAN,
        { isi_respon: 'Ditolak' },
        uYayasan,
        aktorDari(uYayasan),
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      buatMock({ findUnique: { id: ID_PENGADUAN, tujuan_pengaduan: 'BK' } }).service.ubahStatusYayasan(
        'SMP',
        ID_PENGADUAN,
        { status: 'SELESAI' },
        uYayasan,
        aktorDari(uYayasan),
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
