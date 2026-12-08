import 'reflect-metadata';
import {
  BadRequestException, ConflictException, NotFoundException, UnprocessableEntityException,
} from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ROLES, type AuthUser } from '../../common/guards/access';
import type { AkunSiswaService } from './akun-siswa.service';
import { CreateMutasiSiswaDto, ListMutasiSiswaQueryDto, UpdateMutasiSiswaDto } from './mutasi.dto';
import { MutasiService } from './mutasi.service';
import { SiswaController } from './siswa.controller';

type Obj = Record<string, unknown>;

const aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'] };
const waktu = new Date('2026-11-28T08:00:00.000Z');
const ID_SISWA = '11111111-1111-4111-8111-111111111111';
const ID_MUTASI = '22222222-2222-4222-8222-222222222222';
const ID_SEMESTER = '33333333-3333-4333-8333-333333333333';
const ID_TA = '44444444-4444-4444-8444-444444444444';

const orang = (role: Role, sub = 'u-1'): AuthUser => ({
  sub,
  jenjang: ['SD'],
  roles: [{ role, jenjang: 'SD' }],
});

function tenant(tabel: Obj, jenjang: Jenjang = 'SD') {
  const tx = {
    $executeRaw: async () => 1,
    $queryRaw: async () => [],
    semester: { findFirst: async () => ({ id: ID_SEMESTER }), findUnique: async () => ({ id: ID_SEMESTER }) },
    penempatanSiswa: { findMany: async () => [], updateMany: async () => ({ count: 0 }), count: async () => 0 },
    rombel: { update: async () => ({}) },
    ...tabel,
  };
  return {
    jenjang,
    db: tx,
    transaksi: async (_a: unknown, fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  };
}

const mutasiBaris = (o: Obj = {}) => ({
  id: ID_MUTASI,
  id_siswa: ID_SISWA,
  id_semester: ID_SEMESTER,
  jenis: 'KELUAR',
  tanggal: new Date('2026-11-20T00:00:00.000Z'),
  sekolah_asal_tujuan: 'SDN 01 Medan',
  alasan: 'Pindah domisili orang tua',
  no_surat: '001/MUT/SD/2026',
  created_at: waktu,
  updated_at: waktu,
  siswa: {
    id: ID_SISWA,
    nisn: '0012345678',
    nis: '1001',
    nama_lengkap: 'Budi Santoso',
    jenis_kelamin: 'L',
    status_siswa: 'PINDAH',
  },
  semester: {
    id: ID_SEMESTER,
    nama: 'Semester Ganjil',
    semester_ke: 1,
    id_tahun_ajaran: ID_TA,
    tahun_ajaran: { kode: '2026/2027', nama: 'Tahun Ajaran 2026/2027' },
  },
  ...o,
});

const siswaBaruDto = {
  nisn: '0098765432',
  nis: '2026099',
  nama_lengkap: 'Siti Aisyah',
  tanggal_lahir: '2018-05-10',
  tahun_masuk: '2025',
  jenis_kelamin: 'P',
};

const buatSvc = (t: Obj, akun?: Partial<AkunSiswaService>, jenjang: Jenjang = 'SD') =>
  new MutasiService(
    tenant(t, jenjang) as never,
    (akun ?? { buat: async () => 'usr-baru', ubahProfil: async () => {}, cabut: async () => {} }) as never,
  );

describe('MutasiService.list & detail', () => {
  it('mengembalikan daftar berpaginasi dengan relasi siswa, semester/TA, serta semester null', async () => {
    const argsDipakai: Obj[] = [];
    const rows = [mutasiBaris(), mutasiBaris({ id: 'm-2', jenis: 'MASUK', id_semester: null, semester: null })];
    const svc = buatSvc({
      mutasiSiswa: {
        findMany: async (a: Obj) => {
          argsDipakai.push(a);
          return rows;
        },
        count: async () => 25,
      },
    });

    const r = await svc.list({ page: 2, limit: 10 }, orang('ADMIN_JENJANG'));
    expect(r.meta).toEqual({ page: 2, limit: 10, total: 25, total_pages: 3 });
    expect(argsDipakai[0]).toMatchObject({ skip: 10, take: 10 });
    expect(r.data).toHaveLength(2);
    expect(r.data?.[0]).toMatchObject({
      id: ID_MUTASI,
      jenis: 'KELUAR',
      tanggal: '2026-11-20',
      siswa: { nis: '1001', nama_lengkap: 'Budi Santoso', status_siswa: 'PINDAH' },
      semester: { id: ID_SEMESTER, kode_tahun_ajaran: '2026/2027', nama_tahun_ajaran: 'Tahun Ajaran 2026/2027' },
    });
    expect(r.data?.[1]?.semester).toBeNull();
  });

  it('menerapkan seluruh filter: jenis, id_semester, id_tahun_ajaran, id_siswa, rentang tanggal, dan q', async () => {
    const wheres: Obj[] = [];
    const svc = buatSvc({
      mutasiSiswa: {
        findMany: async (a: { where: Obj }) => {
          wheres.push(a.where);
          return [];
        },
        count: async () => 0,
      },
    });

    await svc.list(
      {
        jenis: 'MASUK',
        id_semester: ID_SEMESTER,
        id_tahun_ajaran: ID_TA,
        id_siswa: ID_SISWA,
        tanggal_dari: '2026-07-01',
        tanggal_sampai: '2026-11-30',
        q: 'Budi',
      },
      orang('STAF_TU'),
    );

    expect(wheres[0]).toEqual({
      siswa: { deleted_at: null },
      jenis: 'MASUK',
      id_semester: ID_SEMESTER,
      semester: { is: { id_tahun_ajaran: ID_TA } },
      id_siswa: ID_SISWA,
      tanggal: {
        gte: new Date('2026-07-01T00:00:00.000Z'),
        lte: new Date('2026-11-30T00:00:00.000Z'),
      },
      OR: [
        { siswa: { nama_lengkap: { contains: 'Budi', mode: 'insensitive' } } },
        { siswa: { nisn: { startsWith: 'Budi' } } },
        { siswa: { nis: { startsWith: 'Budi' } } },
        { no_surat: { contains: 'Budi', mode: 'insensitive' } },
        { sekolah_asal_tujuan: { contains: 'Budi', mode: 'insensitive' } },
      ],
    });
  });

  it('menolak tanggal_dari / tanggal_sampai tidak valid di kalender atau terbalik (422)', async () => {
    const svc = buatSvc({ mutasiSiswa: { findMany: async () => [], count: async () => 0 } });
    await expect(svc.list({ tanggal_dari: '2026-02-30' }, orang('ADMIN_JENJANG'))).rejects.toThrow(/tanggal_dari tidak ada di kalender/);
    await expect(svc.list({ tanggal_sampai: '2026-04-31' }, orang('ADMIN_JENJANG'))).rejects.toThrow(/tanggal_sampai tidak ada di kalender/);
    await expect(
      svc.list({ tanggal_dari: '2026-11-20', tanggal_sampai: '2026-11-01' }, orang('ADMIN_JENJANG')),
    ).rejects.toThrow(/tidak boleh sesudah/);
  });

  it('WALI_KELAS dibatasi ke siswa di rombel yang diwalikannya; KS/WK/BK/AJ/TU melihat semua', async () => {
    const wheres: Obj[] = [];
    const svc = buatSvc({
      mutasiSiswa: {
        findMany: async (a: { where: Obj }) => {
          wheres.push(a.where);
          return [];
        },
        count: async () => 0,
        findFirst: async (a: { where: Obj }) => {
          wheres.push(a.where);
          return null;
        },
      },
    });

    await svc.list({}, orang('WALI_KELAS', 'u-wali'));
    await svc.list({}, orang('KEPALA_SEKOLAH'));
    await svc.list({}, orang('GURU_BK'));
    expect(wheres[0].siswa).toEqual({
      deleted_at: null,
      penempatan_siswa: { some: { rombel: { wali_kelas: { id_user: 'u-wali' } } } },
    });
    expect(wheres[1].siswa).toEqual({ deleted_at: null });
    expect(wheres[2].siswa).toEqual({ deleted_at: null });

    await expect(svc.detail(ID_MUTASI, orang('WALI_KELAS', 'u-wali'))).rejects.toBeInstanceOf(NotFoundException);
    expect(wheres[3]).toMatchObject({
      id: ID_MUTASI,
      siswa: { deleted_at: null, penempatan_siswa: { some: { rombel: { wali_kelas: { id_user: 'u-wali' } } } } },
    });
  });

  it('detail mengembalikan data mutasi bila ada dan 404 bila tidak ada', async () => {
    const svcAda = buatSvc({ mutasiSiswa: { findFirst: async () => mutasiBaris() } });
    const r = await svcAda.detail(ID_MUTASI, orang('ADMIN_JENJANG'));
    expect(r.data).toMatchObject({ id: ID_MUTASI, no_surat: '001/MUT/SD/2026' });

    const svcKosong = buatSvc({ mutasiSiswa: { findFirst: async () => null } });
    await expect(svcKosong.detail(ID_MUTASI, orang('ADMIN_JENJANG'))).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('MutasiService.buat - KELUAR', () => {
  it('sukses mutasi keluar: ubah status siswa, tutup penempatan AKTIF, hitung ulang jumlah_siswa rombel, dan insert mutasi', async () => {
    const log: { statusSiswa?: string; statusPenempatan?: string; rombelJumlah: Record<string, number>; mutasiData?: Obj } = {
      rombelJumlah: {},
    };
    const svc = buatSvc({
      $queryRaw: async () => [{ id: ID_SISWA, status_siswa: 'AKTIF' }],
      siswa: {
        update: async (a: { data: { status_siswa: string } }) => {
          log.statusSiswa = a.data.status_siswa;
          return {};
        },
      },
      penempatanSiswa: {
        findMany: async () => [{ id_rombel: 'r-1' }, { id_rombel: 'r-2' }],
        updateMany: async (a: { data: { status: string } }) => {
          log.statusPenempatan = a.data.status;
          return { count: 2 };
        },
        count: async () => 19,
      },
      rombel: {
        update: async (a: { where: { id: string }; data: { jumlah_siswa: number } }) => {
          log.rombelJumlah[a.where.id] = a.data.jumlah_siswa;
          return {};
        },
      },
      mutasiSiswa: {
        create: async (a: { data: Obj }) => {
          log.mutasiData = a.data;
          return mutasiBaris({ jenis: 'KELUAR', siswa: { ...mutasiBaris().siswa, status_siswa: 'PINDAH' } });
        },
      },
    });

    const r = await svc.buat(
      {
        jenis: 'KELUAR',
        id_siswa: ID_SISWA,
        tanggal: '2026-11-20',
        sekolah_asal_tujuan: 'SDN 01 Medan',
        alasan: 'Pindah tugas orang tua',
        no_surat: '001/MUT/SD/2026',
      },
      aktor,
    );

    // Karena sekolah_asal_tujuan diisi dan status_keluar tidak disetel, bawaan PINDAH.
    expect(log.statusSiswa).toBe('PINDAH');
    expect(log.statusPenempatan).toBe('PINDAH');
    expect(log.rombelJumlah).toEqual({ 'r-1': 19, 'r-2': 19 });
    expect(log.mutasiData).toMatchObject({
      id_siswa: ID_SISWA,
      id_semester: ID_SEMESTER,
      jenis: 'KELUAR',
      tanggal: new Date('2026-11-20T00:00:00.000Z'),
      sekolah_asal_tujuan: 'SDN 01 Medan',
    });
    expect(r.message).toBe('Mutasi keluar dicatat');
  });

  it('mutasi keluar tanpa sekolah tujuan otomatis berstatus KELUAR (atau mengikuti status_keluar eksplisit)', async () => {
    const statusTercatat: string[] = [];
    const svc = buatSvc({
      $queryRaw: async () => [{ id: ID_SISWA, status_siswa: 'AKTIF' }],
      siswa: {
        update: async (a: { data: { status_siswa: string } }) => {
          statusTercatat.push(a.data.status_siswa);
          return {};
        },
      },
      mutasiSiswa: { create: async () => mutasiBaris({ sekolah_asal_tujuan: null }) },
    });

    await svc.buat({ jenis: 'KELUAR', id_siswa: ID_SISWA, tanggal: '2026-11-20', alasan: 'Mengundurkan diri' }, aktor);
    await svc.buat(
      { jenis: 'KELUAR', id_siswa: ID_SISWA, tanggal: '2026-11-20', sekolah_asal_tujuan: 'SD Lain', status_keluar: 'KELUAR' },
      aktor,
    );
    expect(statusTercatat).toEqual(['KELUAR', 'KELUAR']);
  });

  it('menolak mutasi keluar untuk siswa tidak ditemukan (404) atau bukan AKTIF (409)', async () => {
    const svcHilang = buatSvc({ $queryRaw: async () => [] });
    await expect(svcHilang.buat({ jenis: 'KELUAR', id_siswa: ID_SISWA, tanggal: '2026-11-20' }, aktor)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    for (const statusLama of ['PINDAH', 'KELUAR', 'LULUS']) {
      let mutasiDibuat = false;
      const svcNonAktif = buatSvc({
        $queryRaw: async () => [{ id: ID_SISWA, status_siswa: statusLama }],
        mutasiSiswa: { create: async () => { mutasiDibuat = true; return mutasiBaris(); } },
      });
      await expect(
        svcNonAktif.buat({ jenis: 'KELUAR', id_siswa: ID_SISWA, tanggal: '2026-11-20' }, aktor),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(mutasiDibuat).toBe(false);
    }
  });

  it('menolak input tidak konsisten pada KELUAR: tanggal mustahil, tanpa id_siswa, atau mengirim siswa_baru (422)', async () => {
    const svc = buatSvc({});
    await expect(svc.buat({ jenis: 'KELUAR', id_siswa: ID_SISWA, tanggal: '2026-02-31' }, aktor)).rejects.toThrow(
      /tanggal tidak ada di kalender/,
    );
    await expect(svc.buat({ jenis: 'KELUAR', tanggal: '2026-11-20' }, aktor)).rejects.toThrow(/wajib mengisi id_siswa/);
    await expect(
      svc.buat({ jenis: 'KELUAR', id_siswa: ID_SISWA, siswa_baru: siswaBaruDto, tanggal: '2026-11-20' }, aktor),
    ).rejects.toThrow(/hanya berlaku untuk mutasi MASUK/);
  });

  it('menolak id_semester yang tidak ada (422); id_semester null eksplisit disimpan null tanpa fallback semester aktif', async () => {
    const svcSemHilang = buatSvc({
      semester: { findFirst: async () => ({ id: ID_SEMESTER }), findUnique: async () => null },
    });
    await expect(
      svcSemHilang.buat({ jenis: 'KELUAR', id_siswa: ID_SISWA, id_semester: ID_SEMESTER, tanggal: '2026-11-20' }, aktor),
    ).rejects.toThrow(/Semester tidak ditemukan/);

    let semTersimpan: unknown = 'belum';
    const svcSemNull = buatSvc({
      $queryRaw: async () => [{ id: ID_SISWA, status_siswa: 'AKTIF' }],
      siswa: { update: async () => ({}) },
      mutasiSiswa: {
        create: async (a: { data: { id_semester: unknown } }) => {
          semTersimpan = a.data.id_semester;
          return mutasiBaris({ id_semester: null, semester: null });
        },
      },
    });
    await svcSemNull.buat({ jenis: 'KELUAR', id_siswa: ID_SISWA, id_semester: null, tanggal: '2026-11-20' }, aktor);
    expect(semTersimpan).toBeNull();
  });
});

describe('MutasiService.buat - MASUK', () => {
  it('siswa sudah terdaftar dan AKTIF: mencatat mutasi masuk tanpa update status berlebih', async () => {
    let siswaDiupdate = false;
    const svc = buatSvc({
      $queryRaw: async () => [{ id: ID_SISWA, status_siswa: 'AKTIF' }],
      siswa: { update: async () => { siswaDiupdate = true; return {}; } },
      mutasiSiswa: { create: async () => mutasiBaris({ jenis: 'MASUK', siswa: { ...mutasiBaris().siswa, status_siswa: 'AKTIF' } }) },
    });

    const r = await svc.buat(
      { jenis: 'MASUK', id_siswa: ID_SISWA, tanggal: '2026-07-15', sekolah_asal_tujuan: 'SDN 05 Deli Serdang' },
      aktor,
    );
    expect(siswaDiupdate).toBe(false);
    expect(r.message).toBe('Mutasi masuk dicatat');
    expect(r.data?.jenis).toBe('MASUK');
  });

  it('siswa sebelumnya PINDAH atau KELUAR: mengaktifkan kembali menjadi AKTIF saat mutasi masuk', async () => {
    let statusBaru: string | undefined;
    const svc = buatSvc({
      $queryRaw: async () => [{ id: ID_SISWA, status_siswa: 'PINDAH' }],
      siswa: {
        update: async (a: { data: { status_siswa: string } }) => {
          statusBaru = a.data.status_siswa;
          return {};
        },
      },
      mutasiSiswa: { create: async () => mutasiBaris({ jenis: 'MASUK', siswa: { ...mutasiBaris().siswa, status_siswa: 'AKTIF' } }) },
    });

    await svc.buat({ jenis: 'MASUK', id_siswa: ID_SISWA, tanggal: '2026-07-15' }, aktor);
    expect(statusBaru).toBe('AKTIF');
  });

  it('siswa berstatus LULUS ditolak 409 untuk mutasi masuk', async () => {
    const svc = buatSvc({ $queryRaw: async () => [{ id: ID_SISWA, status_siswa: 'LULUS' }] });
    await expect(svc.buat({ jenis: 'MASUK', id_siswa: ID_SISWA, tanggal: '2026-07-15' }, aktor)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('mutasi masuk dengan siswa_baru: membuat akun, data siswa AKTIF, dan catatan mutasi dalam satu transaksi', async () => {
    let akunInput: Obj = {};
    let siswaInput: Obj = {};
    let mutasiInput: Obj = {};
    const svc = buatSvc(
      {
        siswa: {
          findFirst: async () => null,
          create: async (a: { data: Obj }) => {
            siswaInput = a.data;
            return { id: 's-baru' };
          },
        },
        mutasiSiswa: {
          create: async (a: { data: Obj }) => {
            mutasiInput = a.data;
            return mutasiBaris({ id_siswa: 's-baru', jenis: 'MASUK' });
          },
        },
      },
      {
        buat: async (_tx: never, p: Obj) => {
          akunInput = p;
          return 'usr-baru';
        },
      },
    );

    const r = await svc.buat(
      {
        jenis: 'MASUK',
        siswa_baru: { ...siswaBaruDto, email: 'Siti@Contoh.ID' },
        tanggal: '2026-07-15',
        sekolah_asal_tujuan: 'SD Harapan Bangsa',
        no_surat: '012/MUT-IN/2026',
      },
      aktor,
    );

    expect(akunInput).toMatchObject({ jenjang: 'SD', nisn: '0098765432', nama_lengkap: 'Siti Aisyah' });
    expect(siswaInput).toMatchObject({ id_user: 'usr-baru', status_siswa: 'AKTIF', email: 'siti@contoh.id' });
    expect(mutasiInput).toMatchObject({ id_siswa: 's-baru', jenis: 'MASUK', sekolah_asal_tujuan: 'SD Harapan Bangsa' });
    expect(r.message).toBe('Mutasi masuk dicatat');
  });

  it('mutasi masuk siswa_baru: menolak usia/tanggal lahir tidak valid (422), atribut >8KB (422), NISN/NIS ganda (409), wilayah tidak ada (422), P2002 (409)', async () => {
    const base = { siswa: { findFirst: async () => null, create: async () => ({ id: 's-baru' }) } };

    await expect(
      buatSvc(base).buat({ jenis: 'MASUK', siswa_baru: { ...siswaBaruDto, tanggal_lahir: '2018-02-31' }, tanggal: '2026-07-15' }, aktor),
    ).rejects.toThrow(/tanggal_lahir tidak ada di kalender/);

    await expect(
      buatSvc(base).buat({ jenis: 'MASUK', siswa_baru: { ...siswaBaruDto, tanggal_lahir: '2999-01-01' }, tanggal: '2026-07-15' }, aktor),
    ).rejects.toThrow(/masa depan/);

    await expect(
      buatSvc(base).buat(
        { jenis: 'MASUK', siswa_baru: { ...siswaBaruDto, atribut_spesifik: { x: 'a'.repeat(9000) } }, tanggal: '2026-07-15' },
        aktor,
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    await expect(
      buatSvc({ siswa: { findFirst: async (a: { where: Obj }) => (a.where.nisn ? { id: 'ada' } : null) } }).buat(
        { jenis: 'MASUK', siswa_baru: siswaBaruDto, tanggal: '2026-07-15' },
        aktor,
      ),
    ).rejects.toThrow('NISN sudah terdaftar');

    await expect(
      buatSvc({ siswa: { findFirst: async (a: { where: Obj }) => (a.where.nis ? { id: 'ada' } : null) } }).buat(
        { jenis: 'MASUK', siswa_baru: siswaBaruDto, tanggal: '2026-07-15' },
        aktor,
      ),
    ).rejects.toThrow('NIS sudah dipakai');

    await expect(
      buatSvc({ ...base, $queryRaw: async () => [] }).buat(
        { jenis: 'MASUK', siswa_baru: { ...siswaBaruDto, kode_wilayah: '99.99.99.9999' }, tanggal: '2026-07-15' },
        aktor,
      ),
    ).rejects.toThrow(/kode_wilayah tidak ditemukan/);

    await expect(
      buatSvc({ siswa: { findFirst: async () => null, create: async () => { throw { code: 'P2002' }; } } }).buat(
        { jenis: 'MASUK', siswa_baru: siswaBaruDto, tanggal: '2026-07-15' },
        aktor,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('menolak kombinasi payload tidak sah pada MASUK (422)', async () => {
    const svc = buatSvc({});
    await expect(
      svc.buat({ jenis: 'MASUK', id_siswa: ID_SISWA, status_keluar: 'PINDAH', tanggal: '2026-07-15' }, aktor),
    ).rejects.toThrow(/status_keluar hanya berlaku untuk mutasi KELUAR/);
    await expect(
      svc.buat({ jenis: 'MASUK', id_siswa: ID_SISWA, siswa_baru: siswaBaruDto, tanggal: '2026-07-15' }, aktor),
    ).rejects.toThrow(/tidak boleh keduanya/);
    await expect(svc.buat({ jenis: 'MASUK', tanggal: '2026-07-15' }, aktor)).rejects.toThrow(/wajib mengisi id_siswa atau siswa_baru/);
  });
});

describe('MutasiService.ubah & hapus', () => {
  it('ubah memperbarui metadata termasuk mengosongkan field nullable; badan kosong 400; tidak ada 404; tanggal invalid 422', async () => {
    let dataDiubah: Obj = {};
    const svc = buatSvc({
      mutasiSiswa: {
        findFirst: async () => ({ id: ID_MUTASI }),
        update: async (a: { data: Obj }) => {
          dataDiubah = a.data;
          return mutasiBaris({ no_surat: '002/MUT/2026', alasan: null });
        },
      },
    });

    await expect(svc.ubah(ID_MUTASI, {}, aktor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.ubah(ID_MUTASI, { tanggal: '2026-02-30' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);

    const r = await svc.ubah(ID_MUTASI, { tanggal: '2026-11-25', no_surat: '002/MUT/2026', alasan: null }, aktor);
    expect(dataDiubah).toEqual({
      tanggal: new Date('2026-11-25T00:00:00.000Z'),
      no_surat: '002/MUT/2026',
      alasan: null,
    });
    expect(r.message).toBe('Data mutasi diperbarui');

    const svcHilang = buatSvc({ mutasiSiswa: { findFirst: async () => null } });
    await expect(svcHilang.ubah(ID_MUTASI, { no_surat: 'X' }, aktor)).rejects.toBeInstanceOf(NotFoundException);

    const svcSemHilang = buatSvc({
      mutasiSiswa: { findFirst: async () => ({ id: ID_MUTASI }) },
      semester: { findUnique: async () => null },
    });
    await expect(svcSemHilang.ubah(ID_MUTASI, { id_semester: ID_SEMESTER }, aktor)).rejects.toThrow(/Semester tidak ditemukan/);
  });

  it('hapus mutasi KELUAR memulihkan status siswa PINDAH/KELUAR/DIKELUARKAN menjadi AKTIF bila tidak ada mutasi KELUAR tersisa', async () => {
    for (const statusLama of ['PINDAH', 'KELUAR', 'DIKELUARKAN']) {
      let dipulihkanKe: string | undefined;
      let dihapusId: string | undefined;
      const svc = buatSvc({
        $queryRaw: async () => [{ id: ID_SISWA, status_siswa: statusLama }],
        mutasiSiswa: {
          findFirst: async (a: { where: Obj }) => (a.where.id ? { id: ID_MUTASI, id_siswa: ID_SISWA, jenis: 'KELUAR' } : null),
          delete: async (a: { where: { id: string } }) => {
            dihapusId = a.where.id;
            return {};
          },
        },
        siswa: {
          update: async (a: { data: { status_siswa: string } }) => {
            dipulihkanKe = a.data.status_siswa;
            return {};
          },
        },
      });

      const r = await svc.hapus(ID_MUTASI, aktor);
      expect(dihapusId).toBe(ID_MUTASI);
      expect(dipulihkanKe).toBe('AKTIF');
      expect(r.data).toEqual({ id: ID_MUTASI, id_siswa: ID_SISWA, status_siswa_dipulihkan: true });
      expect(r.message).toContain('AKTIF');
    }
  });

  it('hapus mutasi KELUAR tidak memulihkan status bila masih ada mutasi KELUAR terbaru lain atau siswa sudah LULUS', async () => {
    let siswaDiupdate = false;
    const svcMasihKeluar = buatSvc({
      $queryRaw: async () => [{ id: ID_SISWA, status_siswa: 'PINDAH' }],
      mutasiSiswa: {
        findFirst: async (a: { where: Obj }) =>
          a.where.id ? { id: ID_MUTASI, id_siswa: ID_SISWA, jenis: 'KELUAR' } : { jenis: 'KELUAR' },
        delete: async () => ({}),
      },
      siswa: { update: async () => { siswaDiupdate = true; return {}; } },
    });
    const r1 = await svcMasihKeluar.hapus(ID_MUTASI, aktor);
    expect(siswaDiupdate).toBe(false);
    expect(r1.data?.status_siswa_dipulihkan).toBe(false);

    const svcLulus = buatSvc({
      $queryRaw: async () => [{ id: ID_SISWA, status_siswa: 'LULUS' }],
      mutasiSiswa: {
        findFirst: async (a: { where: Obj }) => (a.where.id ? { id: ID_MUTASI, id_siswa: ID_SISWA, jenis: 'KELUAR' } : null),
        delete: async () => ({}),
      },
      siswa: { update: async () => { siswaDiupdate = true; return {}; } },
    });
    const r2 = await svcLulus.hapus(ID_MUTASI, aktor);
    expect(siswaDiupdate).toBe(false);
    expect(r2.data?.status_siswa_dipulihkan).toBe(false);
  });

  it('hapus mutasi MASUK hanya menghapus catatan tanpa mengubah siswa; id tidak ada -> 404', async () => {
    let siswaDiupdate = false;
    const svc = buatSvc({
      $queryRaw: async () => [{ id: ID_SISWA, status_siswa: 'AKTIF' }],
      mutasiSiswa: {
        findFirst: async () => ({ id: ID_MUTASI, id_siswa: ID_SISWA, jenis: 'MASUK' }),
        delete: async () => ({}),
      },
      siswa: { update: async () => { siswaDiupdate = true; return {}; } },
    });
    const r = await svc.hapus(ID_MUTASI, aktor);
    expect(siswaDiupdate).toBe(false);
    expect(r.data?.status_siswa_dipulihkan).toBe(false);

    const svcKosong = buatSvc({ mutasiSiswa: { findFirst: async () => null } });
    await expect(svcKosong.hapus(ID_MUTASI, aktor)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('DTO validasi & RBAC Mutasi Siswa', () => {
  const cekDto = async <T extends object>(cls: new () => T, payload: Obj) =>
    (await validate(plainToInstance(cls, payload), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);

  it('CreateMutasiSiswaDto: menolak jenis di luar CHECK DB (MASUK|KELUAR), status_keluar asing, dan format tanggal salah', async () => {
    expect(await cekDto(CreateMutasiSiswaDto, { jenis: 'DO', id_siswa: ID_SISWA, tanggal: '2026-11-20' })).toContain('jenis');
    expect(await cekDto(CreateMutasiSiswaDto, { jenis: 'KELUAR', id_siswa: ID_SISWA, tanggal: '20-11-2026', status_keluar: 'LULUS' })).toEqual(
      expect.arrayContaining(['tanggal', 'status_keluar']),
    );
    expect(await cekDto(CreateMutasiSiswaDto, { jenis: 'KELUAR', id_siswa: ID_SISWA, tanggal: '2026-11-20', status_keluar: 'PINDAH' })).toEqual([]);
  });

  it('UpdateMutasiSiswaDto: tanggal null ditolak (BUG-037), kolom opsional null diterima, field asing ditolak', async () => {
    expect(await cekDto(UpdateMutasiSiswaDto, { tanggal: null })).toContain('tanggal');
    expect(await cekDto(UpdateMutasiSiswaDto, { id_semester: null, sekolah_asal_tujuan: null, alasan: null, no_surat: null })).toEqual([]);
    expect(await cekDto(UpdateMutasiSiswaDto, { jenis: 'MASUK', id_siswa: ID_SISWA })).toEqual(
      expect.arrayContaining(['jenis', 'id_siswa']),
    );
  });

  it('ListMutasiSiswaQueryDto: string kosong dinormalkan ke undefined; limit > 100 atau UUID salah ditolak', async () => {
    expect(await cekDto(ListMutasiSiswaQueryDto, { jenis: '', id_siswa: '', id_tahun_ajaran: '', q: '   ' })).toEqual([]);
    expect(await cekDto(ListMutasiSiswaQueryDto, { jenis: 'INVALID', id_siswa: 'bukan-uuid', limit: 200, page: 0 })).toEqual(
      expect.arrayContaining(['jenis', 'id_siswa', 'limit', 'page']),
    );
  });

  it('RBAC SiswaController untuk endpoint mutasi konsisten (baca vs tulis)', () => {
    const peranBaca = ['ADMIN_JENJANG', 'STAF_TU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU_BK', 'WALI_KELAS'];
    const peranTulis = ['ADMIN_JENJANG', 'STAF_TU'];
    expect(Reflect.getMetadata(ROLES, SiswaController.prototype.listMutasi)).toEqual(peranBaca);
    expect(Reflect.getMetadata(ROLES, SiswaController.prototype.detailMutasi)).toEqual(peranBaca);
    expect(Reflect.getMetadata(ROLES, SiswaController.prototype.buatMutasi)).toEqual(peranTulis);
    expect(Reflect.getMetadata(ROLES, SiswaController.prototype.ubahMutasi)).toEqual(peranTulis);
    expect(Reflect.getMetadata(ROLES, SiswaController.prototype.hapusMutasi)).toEqual(peranTulis);
  });
});
