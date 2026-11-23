import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { AbsensiService, hariIniWib, hariIso } from './absensi.service';

// KEP-25 absensi dua buku: akun sekretaris di buku harian, buku mapel per jam pelajaran, dan konflik untuk wali kelas.
// Tabel palsu sengaja longgar, sama dengan absensi.service.spec.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const user = (role: Role, sub: string) => ({ sub, jenjang: ['SD'] as Jenjang[], roles: [{ role, jenjang: 'SD' as Jenjang }] });
const aktor = (sub: string) => ({ id: sub, roles: [] as string[] });

const hariIni = hariIniWib();
const geser = (hari: number) => new Date(Date.parse(`${hariIni}T00:00:00Z`) + hari * 86_400_000);
const tanggalGeser = (hari: number) => geser(hari).toISOString().slice(0, 10);
/** Hari sekolah terakhir <= hariIni agar tes tidak gagal bila dijalankan pada hari Minggu. */
const hariSekolah = hariIso(hariIni) === 7 ? tanggalGeser(-1) : hariIni;
const hariSekolahLain = hariIso(hariSekolah) === 1 ? tanggalGeser(-2) : tanggalGeser(hariIso(hariIni) === 7 ? -2 : -1);
const semesterAktif = { nama: 'Ganjil', is_active: true, tgl_mulai: geser(-60), tgl_selesai: geser(60) };
const rombel = { id: 'r-1', nama_rombel: '7A', id_semester: 'sem', id_user_sekretaris: 'u-sek', wali_kelas: { id_user: 'u-wali' } };
const anggota = [
  { id_siswa: 's-1', nomor_urut: 1, siswa: { nis: '001', nama_lengkap: 'Andi' } },
  { id_siswa: 's-2', nomor_urut: 2, siswa: { nis: '002', nama_lengkap: 'Budi' } },
];
/** Jadwal hari sekolah, diajar guru akun `u-guru`, rombel walian `u-wali`. */
const jadwal = {
  id: 'j-1', id_pengampu: 'pm-1', id_rombel: 'r-1', id_slot_jam: 'slot-1', id_semester: 'sem', id_mata_pelajaran: 'mp-1', untuk_agama: null,
  hari: hariIso(hariSekolah), jam_ke: 3, jam_mulai: '09:00', jam_selesai: '09:40', kode_mapel: 'BIO', nama_mapel: 'Biologi',
  nama_guru: 'Bu Sari', id_user_guru: 'u-guru', nama_rombel: '7A', id_user_wali: 'u-wali', aktif: true,
};

function tenant(tabel: Baris, sql: string[] = [], hasilQuery: unknown[] = [jadwal]) {
  const tx = {
    $executeRaw: async (s: string[]) => { sql.push(s.join('?')); return 2; },
    $queryRaw: async (s: string[]) => { sql.push(s.join('?')); return hasilQuery; },
    rombel: { findUnique: async () => rombel, findMany: async () => [] },
    semester: { findUnique: async () => semesterAktif },
    slotJam: { count: async () => 6 },
    penempatanSiswa: { findMany: async () => anggota },
    guru: { findFirst: async () => null },
    absensiHarian: { findMany: async () => [] },
    absensiMapel: { findMany: async () => [] },
    ...tabel,
  };
  return { jenjang: 'SD' as Jenjang, db: tx, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
}
const layanan = (t: ReturnType<typeof tenant>) => new AbsensiService(t as never, {} as never);
const items = [{ id_siswa: 's-1', status_kehadiran: 'HADIR' as const }, { id_siswa: 's-2', status_kehadiran: 'IZIN' as const, alasan: ' Lomba ' }];

describe('hariIso', () => {
  it('1 = Senin ... 7 = Minggu', () => {
    expect(hariIso('2026-11-16')).toBe(1);
    expect(hariIso('2026-11-21')).toBe(6);
    expect(hariIso('2026-11-22')).toBe(7);
  });
});

describe('buku harian: akun sekretaris kelas', () => {
  it('rombel-saya memberi peran WALI_KELAS atau SEKRETARIS_KELAS', async () => {
    const svc = layanan(tenant({
      rombel: {
        findMany: async () => [
          { id: 'r-1', nama_rombel: '7A', id_user_sekretaris: 'u-sek', wali_kelas: { id_user: 'u-wali' } },
          { id: 'r-2', nama_rombel: '7B', id_user_sekretaris: null, wali_kelas: { id_user: 'u-sek' } },
        ],
      },
    }));
    await expect(svc.rombelSaya(user('SEKRETARIS_KELAS', 'u-sek'))).resolves.toEqual([
      { id: 'r-1', nama_rombel: '7A', peran: 'SEKRETARIS_KELAS' },
      { id: 'r-2', nama_rombel: '7B', peran: 'WALI_KELAS' },
    ]);
  });

  it('sekretaris rombel itu boleh melihat dan menyimpan; pencatat terakhir = akun sekretaris', async () => {
    const sql: string[] = [];
    const svc = layanan(tenant({}, sql));
    await expect(svc.harian({ id_rombel: 'r-1', tanggal: hariSekolah }, user('SEKRETARIS_KELAS', 'u-sek'))).resolves.toBeDefined();
    await svc.simpan({ id_rombel: 'r-1', tanggal: hariSekolah }, { items }, user('SEKRETARIS_KELAS', 'u-sek'), aktor('u-sek'));
    expect(sql[0]).toContain('id_user_pencatat');
    expect(sql[0]).toContain('ON CONFLICT (id_siswa, tanggal) DO UPDATE');
  });

  it('sekretaris rombel lain = 403; sekretaris tidak boleh membaca konflik', async () => {
    const svc = layanan(tenant({}));
    await expect(svc.harian({ id_rombel: 'r-1', tanggal: hariSekolah }, user('SEKRETARIS_KELAS', 'u-sek-lain')))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.konflik({ id_rombel: 'r-1', tanggal: hariSekolah }, user('SEKRETARIS_KELAS', 'u-sek')))
      .rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('buku mapel', () => {
  it('guru pengampu menyimpan satu upsert per jam; alasan dirapikan; buku harian dan rekap tidak disentuh', async () => {
    const sql: string[] = [];
    const svc = layanan(tenant({}, sql));
    const r = await svc.simpanMapel({ id_jadwal: 'j-1', tanggal: hariSekolah }, { items }, user('GURU', 'u-guru'), aktor('u-guru'));
    expect(r.data).toEqual({ disimpan: 2 });
    const tulis = sql.filter((s) => s.includes('INSERT'));
    expect(tulis).toHaveLength(1);
    expect(tulis[0]).toContain('INSERT INTO absensi_mapel');
    expect(tulis[0]).toContain('ON CONFLICT (id_siswa, tanggal, id_slot_jam) DO UPDATE');
    expect(sql.some((s) => s.includes('absensi_harian') || s.includes('sp_hitung_rekap_absensi'))).toBe(false);
  });

  it('guru lain = 403; wali kelas rombel itu hanya membaca', async () => {
    const svc = layanan(tenant({}));
    await expect(svc.simpanMapel({ id_jadwal: 'j-1', tanggal: hariSekolah }, { items }, user('GURU', 'u-lain'), aktor('u-lain')))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.simpanMapel({ id_jadwal: 'j-1', tanggal: hariSekolah }, { items }, user('WALI_KELAS', 'u-wali'), aktor('u-wali')))
      .rejects.toBeInstanceOf(ForbiddenException);
    const r = await svc.mapel({ id_jadwal: 'j-1', tanggal: hariSekolah }, user('WALI_KELAS', 'u-wali'));
    expect(r.sesi).toMatchObject({ nama_mapel: 'Biologi', jam_ke: 3, jumlah_peserta: 2, jumlah_terisi: 0 });
    expect(r.baris.map((b) => b.status_kehadiran)).toEqual([null, null]);
  });

  it('baris memuat status harian siswa pada tanggal itu (hanya status); null bila harian belum diisi', async () => {
    let query: Baris = {};
    const svc = layanan(tenant({
      absensiHarian: { findMany: async (a: Baris) => { query = a; return [{ id_siswa: 's-1', status_kehadiran: 'IZIN' }]; } },
    }));
    const r = await svc.mapel({ id_jadwal: 'j-1', tanggal: hariSekolah }, user('GURU', 'u-guru'));
    expect(r.baris.map((b) => [b.id_siswa, b.status_harian])).toEqual([['s-1', 'IZIN'], ['s-2', null]]);
    // Hanya id_siswa dan status yang dibaca: keterangan dan bukti harian bukan urusan guru mapel.
    expect(query.select).toEqual({ id_siswa: true, status_kehadiran: true });
    expect(query.where.tanggal).toEqual(new Date(`${hariSekolah}T00:00:00.000Z`));
  });

  it('status harian tidak mengisi isian mapel: status_kehadiran mapel tetap null sampai guru menyimpan', async () => {
    const svc = layanan(tenant({ absensiHarian: { findMany: async () => [{ id_siswa: 's-1', status_kehadiran: 'HADIR' }] } }));
    const r = await svc.mapel({ id_jadwal: 'j-1', tanggal: hariSekolah }, user('GURU', 'u-guru'));
    expect(r.baris[0]).toMatchObject({ status_harian: 'HADIR', status_kehadiran: null, id: null });
    expect(r.sesi.jumlah_terisi).toBe(0);
  });

  it('tanggal bukan hari jam itu = 422; masa depan = 422; siswa bukan peserta = 422', async () => {
    const svc = layanan(tenant({}));
    const guru = user('GURU', 'u-guru');
    await expect(svc.simpanMapel({ id_jadwal: 'j-1', tanggal: hariSekolahLain }, { items }, guru, aktor('u-guru')))
      .rejects.toThrow(/bukan hari jam pelajaran/);
    await expect(svc.simpanMapel({ id_jadwal: 'j-1', tanggal: tanggalGeser(7) }, { items }, guru, aktor('u-guru')))
      .rejects.toThrow(/akan datang/);
    await expect(svc.simpanMapel({ id_jadwal: 'j-1', tanggal: hariSekolah }, { items: [{ id_siswa: 's-9', status_kehadiran: 'HADIR' }] }, guru, aktor('u-guru')))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('mapel agama: hanya siswa yang agamanya sesuai yang menjadi peserta', async () => {
    let where: Baris = {};
    const svc = layanan(tenant({ penempatanSiswa: { findMany: async (a: Baris) => { where = a.where; return [anggota[0]]; } } }, [], [{ ...jadwal, untuk_agama: 'ISLAM' }]));
    await svc.mapel({ id_jadwal: 'j-1', tanggal: hariSekolah }, user('GURU', 'u-guru'));
    expect(where.siswa).toEqual({ deleted_at: null, agama: 'ISLAM' });
  });

  it('jadwal semester tidak aktif = 422', async () => {
    const svc = layanan(tenant({}, [], [{ ...jadwal, aktif: false }]));
    await expect(svc.mapel({ id_jadwal: 'j-1', tanggal: hariSekolah }, user('GURU', 'u-guru'))).rejects.toThrow(/semester aktif/);
  });

  it('sesi hari Minggu = kosong tanpa query', async () => {
    const sql: string[] = [];
    const svc = layanan(tenant({}, sql));
    await expect(svc.sesiMapel({ tanggal: '2026-11-22' }, user('GURU', 'u-guru'))).resolves.toEqual([]);
    expect(sql).toHaveLength(0);
  });
});

describe('sesi riwayat setelah jadwal dipindah (BUG-095)', () => {
  const sesiBaris = { id_jadwal: 'j-1', id_pengampu: 'pm-1', id_rombel: 'r-1', nama_rombel: '7A', id_slot_jam: 'slot-baru', jam_ke: 4, jam_mulai: '10:00', jam_selesai: '10:40', kode_mapel: 'BIO', nama_mapel: 'Biologi', nama_guru: 'Bu Sari', jumlah_peserta: 2, jumlah_terisi: 0 };
  const riwayat = { id_pengampu: 'pm-1', id_rombel: 'r-1', nama_rombel: '7A', id_slot_jam: 'slot-lama', jam_ke: 2, jam_mulai: '08:00', jam_selesai: '08:40', kode_mapel: 'BIO', nama_mapel: 'Biologi', nama_guru: 'Bu Sari', jumlah_peserta: 2, jumlah_terisi: 2 };

  it('presensi di jam yang jadwalnya sudah pindah tetap tampil sebagai sesi riwayat (id_jadwal null), urut jam_ke', async () => {
    const hasil = [[sesiBaris], [riwayat]];
    const t = tenant({});
    (t.db as Baris).$queryRaw = async () => hasil.shift() ?? [];
    const r = await layanan(t).sesiMapel({ tanggal: hariSekolah }, user('GURU', 'u-guru'));
    expect(r.map((x) => [x.jam_ke, x.riwayat, x.id_jadwal])).toEqual([[2, true, null], [4, false, 'j-1']]);
    expect(r[0]).toMatchObject({ id_slot_jam: 'slot-lama', jumlah_terisi: 2 });
  });

  it('sesi riwayat dibuka lewat pengampu + slot (id jadwal kosong); tanpa acuan sama sekali = 400', async () => {
    const riw = { ...jadwal, id: null, id_slot_jam: 'slot-lama' };
    const r = await layanan(tenant({}, [], [riw])).mapel({ id_pengampu: 'pm-1', id_slot_jam: 'slot-lama', tanggal: hariSekolah }, user('GURU', 'u-guru'));
    expect(r.sesi).toMatchObject({ id_jadwal: null, riwayat: true, id_slot_jam: 'slot-lama' });
    await expect(layanan(tenant({})).mapel({ tanggal: hariSekolah } as never, user('GURU', 'u-guru'))).rejects.toThrow(/id_jadwal/);
  });

  it('pasangan pengampu + slot yang tidak punya jadwal maupun presensi = 404', async () => {
    await expect(layanan(tenant({}, [], [])).mapel({ id_pengampu: 'pm-1', id_slot_jam: 'x', tanggal: hariSekolah }, user('GURU', 'u-guru'))).rejects.toThrow(/riwayat presensi/);
  });
});

describe('konflik dua buku', () => {
  it('baris view dikelompokkan per siswa, urut sesuai query', async () => {
    const baris = (jam: number, status: string, alasan: string | null) => ({
      id_siswa: 's-1', nama_lengkap: 'Andi', nis: '001', nomor_urut: 1, status_harian: 'HADIR', keterangan_harian: null,
      id_absensi_mapel: `m-${jam}`, jam_ke: jam, jam_mulai: '07:00', jam_selesai: '07:40', nama_mapel: 'Agama', nama_guru: 'Pak Ali',
      status_mapel: status, alasan,
    });
    const svc = layanan(tenant({}, [], [baris(1, 'IZIN', 'Dipanggil BK'), baris(4, 'ALPHA', null)]));
    const r = await svc.konflik({ id_rombel: 'r-1', tanggal: hariIni }, user('WALI_KELAS', 'u-wali'));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id_siswa: 's-1', status_harian: 'HADIR' });
    expect(r[0]!.mapel.map((m) => [m.jam_ke, m.status_kehadiran, m.alasan])).toEqual([[1, 'IZIN', 'Dipanggil BK'], [4, 'ALPHA', null]]);
  });

  it('guru yang bukan wali kelas rombel itu = 403', async () => {
    const svc = layanan(tenant({}));
    await expect(svc.konflik({ id_rombel: 'r-1', tanggal: hariIni }, user('GURU', 'u-guru'))).rejects.toBeInstanceOf(ForbiddenException);
  });
});
