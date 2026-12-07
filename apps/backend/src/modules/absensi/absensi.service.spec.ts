import { BadRequestException, ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { Readable } from 'node:stream';
import { AbsensiService, hariIniWib, hariIso } from './absensi.service';

// Tabel palsu di test: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const user = (role: Role, sub = 'u-wali') => ({ sub, jenjang: ['SD'] as Jenjang[], roles: [{ role, jenjang: 'SD' as Jenjang }] });
const aktor = (sub = 'u-wali') => ({ id: sub, roles: ['WALI_KELAS'] });

const hariIni = hariIniWib();
const geser = (hari: number) => new Date(Date.parse(`${hariIni}T00:00:00Z`) + hari * 86_400_000);
/** Hari sekolah terakhir <= hariIni agar tes tidak gagal bila dijalankan pada hari Minggu. */
const hariSekolah = hariIso(hariIni) === 7 ? geser(-1).toISOString().slice(0, 10) : hariIni;
/** Hari Minggu terakhir <= hariIni untuk uji BUG-118. */
const mingguLalu = geser(-(hariIso(hariIni) % 7)).toISOString().slice(0, 10);
const semesterAktif = { nama: 'Ganjil', is_active: true, tgl_mulai: geser(-60), tgl_selesai: geser(60) };
const rombel = { id: 'r-1', nama_rombel: '7A', id_semester: 'sem', wali_kelas: { id_user: 'u-wali' } };
const anggota = [
  { id_siswa: 's-1', nomor_urut: 1, siswa: { nis: '001', nama_lengkap: 'Andi' } },
  { id_siswa: 's-2', nomor_urut: 2, siswa: { nis: '002', nama_lengkap: 'Budi' } },
];

/** StorageService palsu. Dipakai ulang oleh absensi.bukti.spec.ts lewat salinan; di sini hanya kebutuhan konstruktor. */
const penyimpanan = () => ({ upload: async () => ({ id: 'obj-1' }), attachStorage: async () => undefined, buka: async () => ({ stream: Readable.from(['x']), mime: 'application/pdf', nama: 'x.pdf', ukuran: 1 }) });

function tenant(tabel: Baris, sql: string[] = []) {
  const tx = {
    $executeRaw: async (s: string[]) => { sql.push(s.join('?')); return 2; },
    $queryRaw: async (s: string[]) => { sql.push(s.join('?')); return [{ n: 3 }]; },
    rombel: { findUnique: async () => rombel },
    semester: { findUnique: async () => semesterAktif },
    slotJam: { count: async () => 6 },
    penempatanSiswa: { findMany: async () => anggota },
    guru: { findFirst: async () => ({ id: 'g-wali' }) },
    absensiHarian: { findMany: async () => [] },
    ...tabel,
  };
  return { jenjang: 'SD' as Jenjang, db: tx, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
}

describe('hariIniWib', () => {
  it('memakai zona WIB: 17.30 UTC sudah berganti hari', () => {
    expect(hariIniWib(new Date('2026-11-13T17:30:00Z'))).toBe('2026-11-14');
    expect(hariIniWib(new Date('2026-11-13T16:59:00Z'))).toBe('2026-11-13');
  });
});

describe('AbsensiService.harian', () => {
  it('semua anggota aktif tampil; yang belum diisi bernilai null (bukan HADIR)', async () => {
    const svc = new AbsensiService(tenant({
      absensiHarian: { findMany: async () => [{ id: 'a-1', id_siswa: 's-1', status_kehadiran: 'SAKIT', keterangan: 'Demam', id_storage_object_bukti: 'obj-9' }] },
    }) as never, penyimpanan() as never);
    const r = await svc.harian({ id_rombel: 'r-1', tanggal: hariIni }, user('WALI_KELAS'));
    expect(r.baris).toEqual([
      { id_siswa: 's-1', nomor_urut: 1, nis: '001', nama_lengkap: 'Andi', id: 'a-1', status_kehadiran: 'SAKIT', keterangan: 'Demam', ada_bukti: true },
      { id_siswa: 's-2', nomor_urut: 2, nis: '002', nama_lengkap: 'Budi', id: null, status_kehadiran: null, keterangan: null, ada_bukti: false },
    ]);
  });

  it('guru yang bukan wali kelas rombel itu = 403; admin jenjang boleh', async () => {
    const svc = new AbsensiService(tenant({}) as never, penyimpanan() as never);
    await expect(svc.harian({ id_rombel: 'r-1', tanggal: hariIni }, user('GURU', 'u-lain'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.harian({ id_rombel: 'r-1', tanggal: hariIni }, user('ADMIN_JENJANG', 'u-admin'))).resolves.toBeDefined();
  });

  it('tanggal di luar semester aktif = 422', async () => {
    const svc = new AbsensiService(tenant({}) as never, penyimpanan() as never);
    const jauh = geser(-90).toISOString().slice(0, 10);
    await expect(svc.harian({ id_rombel: 'r-1', tanggal: jauh }, user('WALI_KELAS'))).rejects.toThrow(/di luar semester aktif/);
    const tidakAktif = new AbsensiService(tenant({ semester: { findUnique: async () => ({ ...semesterAktif, is_active: false }) } }) as never, penyimpanan() as never);
    await expect(tidakAktif.harian({ id_rombel: 'r-1', tanggal: hariIni }, user('WALI_KELAS'))).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe('AbsensiService.simpan', () => {
  const items = [{ id_siswa: 's-1', status_kehadiran: 'HADIR' as const }, { id_siswa: 's-2', status_kehadiran: 'IZIN' as const, keterangan: ' Acara ' }];

  it('wali kelas: satu upsert lalu rekap bulan itu dihitung ulang di transaksi yang sama', async () => {
    const sql: string[] = [];
    const svc = new AbsensiService(tenant({}, sql) as never, penyimpanan() as never);
    const r = await svc.simpan({ id_rombel: 'r-1', tanggal: hariSekolah }, { items }, user('WALI_KELAS'), aktor());
    expect(sql).toHaveLength(2);
    expect(sql[0]).toContain('ON CONFLICT (id_siswa, tanggal) DO UPDATE');
    expect(sql[1]).toContain('sp_hitung_rekap_absensi');
    expect(r.data).toEqual({ disimpan: 2, rekap: { bulan: Number(hariSekolah.slice(5, 7)), tahun: Number(hariSekolah.slice(0, 4)) } });
  });

  it('bukan wali kelas rombel itu = 403 dan tidak menulis apa pun', async () => {
    const sql: string[] = [];
    const svc = new AbsensiService(tenant({}, sql) as never, penyimpanan() as never);
    await expect(svc.simpan({ id_rombel: 'r-1', tanggal: hariSekolah }, { items }, user('WALI_KELAS', 'u-lain'), aktor('u-lain')))
      .rejects.toBeInstanceOf(ForbiddenException);
    // Kepala sekolah boleh membaca, tetapi tidak menulis.
    await expect(svc.simpan({ id_rombel: 'r-1', tanggal: hariSekolah }, { items }, user('KEPALA_SEKOLAH', 'u-ks'), aktor('u-ks')))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(sql).toHaveLength(0);
  });

  it('tanggal besok = 422; siswa bukan anggota = 422; siswa ganda = 422', async () => {
    const svc = new AbsensiService(tenant({}) as never, penyimpanan() as never);
    const besok = geser(1).toISOString().slice(0, 10);
    await expect(svc.simpan({ id_rombel: 'r-1', tanggal: besok }, { items }, user('WALI_KELAS'), aktor())).rejects.toThrow(/akan datang/);
    await expect(svc.simpan({ id_rombel: 'r-1', tanggal: hariSekolah }, { items: [{ id_siswa: 's-9', status_kehadiran: 'HADIR' }] }, user('WALI_KELAS'), aktor()))
      .rejects.toThrow('1 siswa bukan anggota aktif 7A');
    await expect(svc.simpan({ id_rombel: 'r-1', tanggal: hariSekolah }, { items: [items[0]!, items[0]!] }, user('WALI_KELAS'), aktor()))
      .rejects.toThrow(/lebih dari sekali/);
  });

  it('BUG-118: hari Minggu dan hari tanpa jam pelajaran ditolak 422 dan tidak menulis apa pun', async () => {
    const sql: string[] = [];
    const svc = new AbsensiService(tenant({}, sql) as never, penyimpanan() as never);
    await expect(svc.simpan({ id_rombel: 'r-1', tanggal: mingguLalu }, { items }, user('WALI_KELAS'), aktor()))
      .rejects.toThrow(/hari Minggu/);
    const tanpaJam = new AbsensiService(tenant({ slotJam: { count: async () => 0 } }, sql) as never, penyimpanan() as never);
    await expect(tanpaJam.simpan({ id_rombel: 'r-1', tanggal: hariSekolah }, { items }, user('WALI_KELAS'), aktor()))
      .rejects.toThrow(/tidak ada jam pelajaran/);
    expect(sql).toHaveLength(0);
  });
});

describe('AbsensiService.rekap', () => {
  const baris = {
    id_siswa: 's-1', id_rombel: 'r-1', bulan: 11, tahun: 2026, total_hadir: 18, total_sakit: 1, total_izin: 0, total_alpha: 1,
    total_hari_efektif: 20, persentase_kehadiran: '90.00', siswa: { nama_lengkap: 'Andi', nis: '001' }, rombel: { nama_rombel: '7A' },
  };

  it('siswa selalu melihat dirinya sendiri; persentase menjadi number', async () => {
    let where: Baris = {};
    const svc = new AbsensiService(tenant({
      siswa: { findFirst: async () => ({ id: 's-1' }) },
      rekapAbsensiBulanan: { findMany: async (a: Baris) => { where = a.where; return [baris]; } },
    }) as never, penyimpanan() as never);
    const r = await svc.rekap({ id_siswa: 's-lain', bulan: 11, tahun: 2026 }, user('SISWA'));
    expect(where).toEqual({ bulan: 11, tahun: 2026, id_siswa: 's-1' });
    expect(r[0]).toMatchObject({ nama_lengkap: 'Andi', persentase_kehadiran: 90 });
  });

  it('admin wajib filter; wali kelas hanya rombel perwaliannya; orang tua hanya anaknya', async () => {
    const svc = new AbsensiService(tenant({ siswaOrtu: { findFirst: async () => null }, rekapAbsensiBulanan: { findMany: async () => [] } }) as never, penyimpanan() as never);
    await expect(svc.rekap({}, user('ADMIN_JENJANG'))).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.rekap({ id_rombel: 'r-1' }, user('WALI_KELAS', 'u-lain'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.rekap({ id_rombel: 'r-1' }, user('WALI_KELAS'))).resolves.toEqual([]);
    await expect(svc.rekap({ id_siswa: 's-1' }, user('ORANG_TUA'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('AUD-04 multi-role GURU+ORANG_TUA tanpa id_rombel jatuh ke hak orang tua anak', async () => {
    let where: Baris = {};
    const multi = {
      sub: 'u-multi',
      jenjang: ['SD'] as Jenjang[],
      roles: [{ role: 'GURU' as Role, jenjang: 'SD' as Jenjang }, { role: 'ORANG_TUA' as Role, jenjang: 'SD' as Jenjang }],
    };
    const svc = new AbsensiService(tenant({
      siswaOrtu: { findFirst: async () => ({ id: 'so-1' }) },
      rekapAbsensiBulanan: { findMany: async (a: Baris) => { where = a.where; return [baris]; } },
    }) as never, penyimpanan() as never);

    await expect(svc.rekap({ bulan: 11, tahun: 2026 }, multi)).rejects.toBeInstanceOf(BadRequestException);
    const res = await svc.rekap({ id_siswa: 's-1', bulan: 11, tahun: 2026 }, multi);
    expect(where).toEqual({ bulan: 11, tahun: 2026, id_siswa: 's-1' });
    expect(res).toHaveLength(1);
  });
});

describe('AbsensiService.riwayat (ROLE-02)', () => {
  it('SISWA melihat riwayat bulan terpilih; ORANG_TUA wajib id_siswa anak (400/403)', async () => {
    const svcSiswa = new AbsensiService(tenant({
      siswa: { findFirst: async () => ({ id: 's-1' }) },
      absensiHarian: {
        findMany: async () => [
          {
            id: 'a-1',
            tanggal: new Date('2026-11-10T00:00:00.000Z'),
            status_kehadiran: 'SAKIT',
            jam_masuk: '07:15',
            jam_pulang: '12:00',
            keterangan: 'Demam',
            id_storage_object_bukti: 'obj-1',
          },
        ],
      },
    }) as never, penyimpanan() as never);

    const resSiswa = await svcSiswa.riwayat({ bulan: 11, tahun: 2026 }, user('SISWA', 'u-s'));
    expect(resSiswa).toEqual([
      {
        id: 'a-1',
        tanggal: '2026-11-10',
        status_kehadiran: 'SAKIT',
        jam_masuk: '07:15',
        jam_pulang: '12:00',
        keterangan: 'Demam',
        ada_bukti: true,
      },
    ]);

    const svcOrtuMissing = new AbsensiService(tenant({}) as never, penyimpanan() as never);
    await expect(svcOrtuMissing.riwayat({ bulan: 11, tahun: 2026 }, user('ORANG_TUA', 'u-o'))).rejects.toBeInstanceOf(BadRequestException);

    const svcOrtuForeign = new AbsensiService(tenant({ siswaOrtu: { findFirst: async () => null } }) as never, penyimpanan() as never);
    await expect(svcOrtuForeign.riwayat({ id_siswa: 's-9', bulan: 11, tahun: 2026 }, user('ORANG_TUA', 'u-o'))).rejects.toBeInstanceOf(ForbiddenException);

    const svcOrtuOk = new AbsensiService(tenant({
      siswaOrtu: { findFirst: async () => ({ id: 'so-1' }) },
      absensiHarian: { findMany: async () => [] },
    }) as never, penyimpanan() as never);
    await expect(svcOrtuOk.riwayat({ id_siswa: 's-1', bulan: 11, tahun: 2026 }, user('ORANG_TUA', 'u-o'))).resolves.toEqual([]);
  });
});
