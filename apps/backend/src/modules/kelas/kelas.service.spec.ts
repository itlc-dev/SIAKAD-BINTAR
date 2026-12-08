import { BadRequestException, ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import { KelasService } from './kelas.service';
import { RombelService } from './rombel.service';
import { TahunAjaranService } from './tahun-ajaran.service';

// Tabel palsu di test: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'] };
const tgl = new Date('2026-11-07T00:00:00.000Z');
const admin = { sub: 'u-1', jenjang: ['SD'] as Jenjang[], roles: [{ role: 'ADMIN_JENJANG' as const, jenjang: 'SD' as Jenjang }] };
const guru = { sub: 'u-9', jenjang: ['SD'] as Jenjang[], roles: [{ role: 'GURU' as const, jenjang: 'SD' as Jenjang }] };

/** TenantPrisma palsu: `transaksi` meneruskan `tx` yang sama dengan `db`. Tiap tes mengisi tabel yang dipakainya. */
function tenant(jenjang: Jenjang, tabel: Baris) {
  const tx = { $executeRaw: async () => 0, $queryRaw: async () => [], ...tabel };
  return { jenjang, db: tx, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
}

describe('KelasService.buat', () => {
  const kelasKosong = { findFirst: async () => null, create: async (a: Baris) => ({ id: 'k-1', created_at: tgl, updated_at: tgl, is_active: true, ...a.data }) };

  it('tingkat di luar jenjang ditolak 422', async () => {
    const svc = new KelasService(tenant('SD', { kelas: kelasKosong }) as never);
    await expect(svc.buat({ nama_kelas: 'X', tingkat: '10' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.buat({ nama_kelas: 'X', tingkat: '10' }, aktor)).rejects.toThrow(/tidak berlaku untuk SD/);
  });

  it('SMK wajib program_keahlian (peminatan); jenjang lain menolaknya', async () => {
    // Kedua sekolah SMK (SMKTR dan SMKBM) tunduk pada aturan yang sama.
    for (const unit of ['SMKTR', 'SMKBM'] as const) {
      const smk = new KelasService(tenant(unit, { kelas: kelasKosong }) as never);
      await expect(smk.buat({ nama_kelas: 'X', tingkat: '10' }, aktor)).rejects.toThrow(/wajib untuk SMK/);
    }
    const sma = new KelasService(tenant('SMA', { kelas: kelasKosong }) as never);
    await expect(sma.buat({ nama_kelas: 'X', tingkat: '10', program_keahlian: 'TR' }, aktor)).rejects.toThrow(/hanya untuk SMK/);
  });

  it('fase diturunkan dari tingkat bila tidak diisi, kolom opsional menjadi null', async () => {
    const svc = new KelasService(tenant('SMP', { kelas: kelasKosong }) as never);
    const r = await svc.buat({ nama_kelas: 'Kelas 7', tingkat: '7' }, aktor);
    expect(r.data).toMatchObject({ tingkat: '7', fase: 'D', program_keahlian: null, kapasitas: null, id_ruangan: null });
    expect(r.message).toBe('Kelas dibuat');
  });

  it('fase selalu dari tingkat, walau klien mengirim fase lain', async () => {
    const svc = new KelasService(tenant('SMP', { kelas: kelasKosong }) as never);
    const r = await svc.buat({ nama_kelas: 'Kelas 7', tingkat: '7', fase: 'A' } as never, aktor);
    expect(r.data).toMatchObject({ fase: 'D' });
  });

  it('ubah memperbaiki fase lama yang tidak cocok dengan tingkat', async () => {
    let data: Baris = {};
    const kelas = {
      findUnique: async () => ({ id: 'k-1', tingkat: '7', nama_kelas: 'Kelas 7', program_keahlian: null }),
      update: async (a: Baris) => { data = a.data; return { id: 'k-1', created_at: tgl, updated_at: tgl, tingkat: '7', ...a.data }; },
    };
    await new KelasService(tenant('SMP', { kelas }) as never).ubah('k-1', { kapasitas: 30 }, aktor);
    expect(data.fase).toBe('D');
  });

  it('nama, tingkat, dan program yang sama = 409', async () => {
    const svc = new KelasService(tenant('SD', { kelas: { ...kelasKosong, findFirst: async () => ({ id: 'k-0' }) } }) as never);
    await expect(svc.buat({ nama_kelas: 'Kelas 1', tingkat: '1' }, aktor)).rejects.toBeInstanceOf(ConflictException);
  });

  it('ruangan yang tidak ada = 422', async () => {
    const svc = new KelasService(tenant('SD', { kelas: kelasKosong, ruangan: { findUnique: async () => null } }) as never);
    await expect(svc.buat({ nama_kelas: 'Kelas 1', tingkat: '1', id_ruangan: 'r-x' }, aktor)).rejects.toThrow('Ruangan tidak ditemukan');
  });
});

describe('KelasService.hapus', () => {
  it('kelas yang punya rombel tidak dihapus (409), kelas kosong dihapus', async () => {
    let dihapus = false;
    const kelas = { findUnique: async () => ({ id: 'k-1' }), delete: async () => { dihapus = true; } };
    await expect(new KelasService(tenant('SD', { kelas, rombel: { count: async () => 2 } }) as never).hapus('k-1', aktor)).rejects.toBeInstanceOf(ConflictException);
    expect(dihapus).toBe(false);
    await new KelasService(tenant('SD', { kelas, rombel: { count: async () => 0 } }) as never).hapus('k-1', aktor);
    expect(dihapus).toBe(true);
  });

  it('kelas tidak ada = 404', async () => {
    const svc = new KelasService(tenant('SD', { kelas: { findUnique: async () => null }, rombel: { count: async () => 0 } }) as never);
    await expect(svc.hapus('k-x', aktor)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('TahunAjaranService', () => {
  const ta = (o: Baris = {}) => ({ id: 'ta-1', kode: '2026/2027', nama: 'Tahun Ajaran 2026/2027 (13 Juli 2026 - 19 Juni 2027)', tgl_mulai: new Date('2026-07-13'), tgl_selesai: new Date('2027-06-19'), is_active: false, created_at: tgl, ...o });

  it('kode bukan XXXX/XXXX atau tahun tidak berurutan ditolak 422', async () => {
    const svc = new TahunAjaranService(tenant('SD', { tahunAjaran: {} }) as never);
    await expect(svc.buatTahunAjaran({ kode: 'bebas', tgl_mulai: '2026-07-13', tgl_selesai: '2027-06-19' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.buatTahunAjaran({ kode: '2026/2028', tgl_mulai: '2026-07-13', tgl_selesai: '2027-06-19' }, aktor)).rejects.toMatchObject({ response: { message: [{ field: 'kode', message: expect.stringMatching(/2026\/2027/) }] } });
    await expect(svc.buatTahunAjaran({ kode: '2026/2025', tgl_mulai: '2026-07-13', tgl_selesai: '2027-06-19' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('buatTahunAjaran membentuk nama otomatis mengikuti kode dan tanggal input user', async () => {
    let tersimpan: Baris = {};
    const svc = new TahunAjaranService(tenant('SD', {
      tahunAjaran: {
        findMany: async () => [],
        create: async (a: Baris) => { tersimpan = a.data; return ta({ ...a.data }); },
      },
    }) as never);
    const r = await svc.buatTahunAjaran({ kode: '2026/2027', nama: 'Bebas', tgl_mulai: '2026-07-13', tgl_selesai: '2027-06-19' }, aktor);
    expect(tersimpan.nama).toBe('Tahun Ajaran 2026/2027 (13 Juli 2026 - 19 Juni 2027)');
    expect(r.data.nama).toBe('Tahun Ajaran 2026/2027 (13 Juli 2026 - 19 Juni 2027)');
  });

  it('tanggal yang tidak ada di kalender dan selesai sebelum mulai ditolak 422', async () => {
    const svc = new TahunAjaranService(tenant('SD', { tahunAjaran: {} }) as never);
    await expect(svc.buatTahunAjaran({ kode: '2026/2027', tgl_mulai: '2026-02-31', tgl_selesai: '2027-06-19' }, aktor)).rejects.toThrow(/tidak ada di kalender/);
    await expect(svc.buatTahunAjaran({ kode: '2026/2027', tgl_mulai: '2027-06-19', tgl_selesai: '2026-07-13' }, aktor)).rejects.toThrow(/tidak boleh sebelum/);
  });

  it('kode ganda (P2002) dijawab 409', async () => {
    const svc = new TahunAjaranService(tenant('SD', { tahunAjaran: { findMany: async () => [], create: async () => { throw { code: 'P2002' }; } } }) as never);
    await expect(svc.buatTahunAjaran({ kode: '2026/2027', nama: 'TA', tgl_mulai: '2026-07-13', tgl_selesai: '2027-06-19' }, aktor)).rejects.toThrow('Kode tahun ajaran sudah dipakai');
  });

  it('BUG-069: tahun ajaran yang beririsan dengan tahun ajaran lain = 409', async () => {
    const tabel = { tahunAjaran: { findMany: async () => [{ kode: '2026/2027', tgl_mulai: new Date('2026-07-13'), tgl_selesai: new Date('2027-06-19') }], create: async () => ta() } };
    const svc = new TahunAjaranService(tenant('SD', tabel) as never);
    await expect(svc.buatTahunAjaran({ kode: '2027/2028', nama: 'TA', tgl_mulai: '2027-06-19', tgl_selesai: '2028-06-17' }, aktor)).rejects.toThrow(/bertumpang tindih dengan tahun ajaran 2026\/2027/);
    await expect(svc.buatTahunAjaran({ kode: '2027/2028', nama: 'TA', tgl_mulai: '2027-07-12', tgl_selesai: '2028-06-17' }, aktor)).resolves.toBeDefined();
  });

  it('BUG-069: semester yang beririsan atau Genap yang mendahului Ganjil ditolak', async () => {
    const lain = [{ id_tahun_ajaran: 'ta-1', semester_ke: 1, tgl_mulai: new Date('2026-07-13'), tgl_selesai: new Date('2026-12-19'), tahun_ajaran: { kode: '2026/2027' } }];
    const tabel = { tahunAjaran: { findUnique: async () => ta() }, semester: { findMany: async () => lain, create: async () => ({}) } };
    const svc = new TahunAjaranService(tenant('SD', tabel) as never);
    await expect(svc.buatSemester({ id_tahun_ajaran: 'ta-1', semester_ke: 2, nama: 'Genap', tgl_mulai: '2026-12-01', tgl_selesai: '2027-06-19' }, aktor)).rejects.toThrow(/bertumpang tindih dengan semester Ganjil/);
    await expect(svc.buatSemester({ id_tahun_ajaran: 'ta-1', semester_ke: 2, nama: 'Genap', tgl_mulai: '2026-12-19', tgl_selesai: '2027-06-19' }, aktor)).rejects.toThrow(/bertumpang tindih/);
  });

  it('semester di luar periode tahun ajaran = 422', async () => {
    const svc = new TahunAjaranService(tenant('SD', { tahunAjaran: { findUnique: async () => ta() }, semester: {} }) as never);
    await expect(svc.buatSemester({ id_tahun_ajaran: 'ta-1', semester_ke: 1, nama: 'Ganjil', tgl_mulai: '2026-06-01', tgl_selesai: '2026-12-19' }, aktor))
      .rejects.toThrow(/di dalam periode tahun ajaran/);
  });

  it('buatSemester tanpa nama mengisi otomatis "Semester Ganjil" / "Semester Genap"', async () => {
    const dibuat: Baris[] = [];
    const semester = {
      findMany: async () => [],
      create: async (a: Baris) => {
        dibuat.push(a.data);
        return { id: `s-${a.data.semester_ke}`, ...a.data, is_active: false, created_at: tgl, tahun_ajaran: { kode: '2026/2027' } };
      },
    };
    const svc = new TahunAjaranService(tenant('SD', { tahunAjaran: { findUnique: async () => ta() }, semester }) as never);
    const ganjil = await svc.buatSemester({ id_tahun_ajaran: 'ta-1', semester_ke: 1, tgl_mulai: '2026-07-13', tgl_selesai: '2026-12-19' }, aktor);
    const genap = await svc.buatSemester({ id_tahun_ajaran: 'ta-1', semester_ke: 2, tgl_mulai: '2027-01-04', tgl_selesai: '2027-06-19' }, aktor);
    expect(dibuat[0]?.nama).toBe('Semester Ganjil');
    expect(dibuat[1]?.nama).toBe('Semester Genap');
    expect(ganjil.data.nama).toBe('Semester Ganjil');
    expect(genap.data.nama).toBe('Semester Genap');
  });

  /** Semester milik tahun ajaran yang diaktifkan, sebagaimana dibaca service (BUG-01 / AUD-02). */
  const semesterTa = (...s: Baris[]) => s.map((x, i) => ({ id: `s-${i}`, semester_ke: 1, is_active: false, ...x }));

  function aktivasi(semester: Baris[], aktifTa: Baris | null = null, aktifSem: Baris | null = null) {
    let sql = '';
    const tabel = {
      tahunAjaran: {
        findUnique: async () => ({ id: 'ta-2', tgl_mulai: new Date('2027-07-12'), is_active: aktifTa?.id === 'ta-2', semester }),
        findFirst: async () => aktifTa,
        findUniqueOrThrow: async () => ta({ id: 'ta-2', is_active: true }),
      },
      semester: {
        findFirst: async () => aktifSem,
      },
      $queryRaw: async (s: TemplateStringsArray) => {
        sql = s.join('?');
        return [{ hasil: { berubah: true, arah: aktifTa ? 'MAJU' : 'AWAL' } }];
      },
    };
    const t = {
      ...tenant('SD', tabel),
      yayasan: { user: { findUnique: async () => ({ password_hash: 'hash-ok', is_active: true, deleted_at: null }) } },
    };
    const pw = { verify: async (plain: string) => plain === 'Benar#2026' };
    return {
      getSql: () => sql,
      svc: new TahunAjaranService(t as never, pw as never),
    };
  }

  it('aktivasi awal tahun ajaran memanggil sp_aktifkan_tahun_ajaran tanpa butuh sandi/alasan (BUG-01)', async () => {
    const { getSql, svc } = aktivasi(semesterTa({ id: 's-ganjil', semester_ke: 1 }, { id: 's-genap', semester_ke: 2 }));
    const r = await svc.aktifkanTahunAjaran('ta-2', {}, admin, aktor);
    expect(getSql()).toContain('sp_aktifkan_tahun_ajaran');
    expect(r.data).toMatchObject({ id: 'ta-2', is_active: true });
  });

  it('BUG-01 + AUD-02: mengganti TA aktif lain wajib alasan 10-500 char & kata sandi benar, lalu memanggil sp_aktifkan_tahun_ajaran', async () => {
    const { getSql, svc } = aktivasi(
      semesterTa({ id: 's-ganjil', semester_ke: 1 }),
      { id: 'ta-aktif', tgl_mulai: new Date('2026-07-13') },
      { id: 's-aktif', id_tahun_ajaran: 'ta-aktif' },
    );
    await expect(svc.aktifkanTahunAjaran('ta-2', { alasan: 'pendek', kata_sandi: 'Benar#2026' }, admin, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.aktifkanTahunAjaran('ta-2', { alasan: 'Koreksi operasional tahun ajaran', kata_sandi: 'Salah' }, admin, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);

    const okRes = await svc.aktifkanTahunAjaran(
      'ta-2',
      { alasan: 'Koreksi operasional tahun ajaran baru', kata_sandi: 'Benar#2026' },
      admin,
      aktor,
    );
    expect(getSql()).toContain('sp_aktifkan_tahun_ajaran');
    expect(okRes.data).toMatchObject({ id: 'ta-2', is_active: true });
  });

  it('BUG-01: tahun ajaran tanpa semester ditolak 422', async () => {
    const { svc } = aktivasi([]);
    await expect(svc.aktifkanTahunAjaran('ta-2', {}, admin, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.aktifkanTahunAjaran('ta-2', {}, admin, aktor)).rejects.toThrow(/belum memiliki semester/);
  });

  it('BUG-01: mengaktifkan ulang TA yang sudah aktif tetap idempoten tanpa minta sandi', async () => {
    const { getSql, svc } = aktivasi(
      semesterTa({ id: 's-ganjil', semester_ke: 1 }, { id: 's-genap', semester_ke: 2, is_active: true }),
      { id: 'ta-2' },
      { id: 's-genap', id_tahun_ajaran: 'ta-2' },
    );
    const r = await svc.aktifkanTahunAjaran('ta-2', {}, admin, aktor);
    expect(getSql()).toContain('sp_aktifkan_tahun_ajaran');
    expect(r.message).toContain('sudah aktif');
  });

  it('BUG-01: aktifkanSemester berpindah terkontrol wajib sandi + alasan saat ada semester aktif lain', async () => {
    let sql = '';
    const semBaru = {
      id: 's-2', id_tahun_ajaran: 'ta-2', semester_ke: 2, nama: 'Semester Genap',
      tgl_mulai: new Date('2027-01-04'), tgl_selesai: new Date('2027-06-19'), is_active: true, created_at: tgl,
      tahun_ajaran: { kode: '2026/2027' },
    };
    const t = {
      ...tenant('SD', {
        tahunAjaran: { findFirst: async () => ({ id: 'ta-1' }) },
        semester: {
          findUnique: async () => ({ id: 's-2', id_tahun_ajaran: 'ta-2', is_active: false }),
          findFirst: async () => ({ id: 's-1' }),
          findUniqueOrThrow: async () => semBaru,
        },
        $queryRaw: async (s: TemplateStringsArray) => {
          sql = s.join('?');
          return [{ hasil: { berubah: true, arah: 'MAJU' } }];
        },
      }),
      yayasan: { user: { findUnique: async () => ({ password_hash: 'hash-ok', is_active: true, deleted_at: null }) } },
    };
    const pw = { verify: async (plain: string) => plain === 'Benar#2026' };
    const svc = new TahunAjaranService(t as never, pw as never);

    await expect(svc.aktifkanSemester('s-2', { alasan: 'Cukup panjang alasan ganti', kata_sandi: 'Salah' }, admin, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    const res = await svc.aktifkanSemester('s-2', { alasan: 'Cukup panjang alasan ganti', kata_sandi: 'Benar#2026' }, admin, aktor);
    expect(sql).toContain('sp_aktifkan_semester');
    expect(res.data).toMatchObject({ id: 's-2', is_active: true });
  });

  it('AUD-01: semesterAktif mengembalikan ringkasan tanpa PII atau null bila belum ada', async () => {
    const sem = {
      id: 's-1', id_tahun_ajaran: 'ta-1', semester_ke: 1, nama: 'Semester Ganjil',
      tgl_mulai: new Date('2026-07-13'), tgl_selesai: new Date('2026-12-19'), is_active: true, created_at: tgl,
      tahun_ajaran: { kode: '2026/2027' },
    };
    const svcAda = new TahunAjaranService(tenant('SD', { semester: { findFirst: async () => sem } }) as never);
    const res = await svcAda.semesterAktif();
    expect(res.data).toEqual({
      id: 's-1', id_tahun_ajaran: 'ta-1', kode_tahun_ajaran: '2026/2027',
      semester_ke: 1, nama: 'Semester Ganjil', tgl_mulai: '2026-07-13', tgl_selesai: '2026-12-19',
    });
    const svcKosong = new TahunAjaranService(tenant('SD', { semester: { findFirst: async () => null } }) as never);
    expect((await svcKosong.semesterAktif()).data).toBeNull();
  });

  it('BUG-01: ubahTahunAjaran tolak body kosong (400), boleh ubah nama, tolak ubah tanggal pada TA aktif (409)', async () => {
    const taAktifRow = { ...ta({ is_active: true }), semester: [] };
    const svc = new TahunAjaranService(tenant('SD', {
      tahunAjaran: {
        findUnique: async () => taAktifRow,
        findFirst: async () => ({ id: 'ta-1', tgl_mulai: taAktifRow.tgl_mulai }),
        update: async (a: Baris) => ({ ...taAktifRow, ...a.data }),
      },
    }) as never);
    await expect(svc.ubahTahunAjaran('ta-1', {}, aktor)).rejects.toBeInstanceOf(BadRequestException);
    const ubahNama = await svc.ubahTahunAjaran('ta-1', { nama: 'TA 2026/2027 Revisi' }, aktor);
    expect(ubahNama.data.nama).toBe('TA 2026/2027 Revisi');
    await expect(svc.ubahTahunAjaran('ta-1', { tgl_mulai: '2026-07-20' }, aktor)).rejects.toBeInstanceOf(ConflictException);
  });

  it('kesiapanNaikSemester menyusun alasan_belum_siap dari fn_kesiapan_naik_semester (K-14)', async () => {
    const raw = {
      semester_aktif: { id: 's-1', id_tahun_ajaran: 'ta-1', kode_tahun_ajaran: '2026/2027', semester_ke: 1, nama: 'Ganjil', tgl_mulai: '2026-07-13', tgl_selesai: '2026-12-19', is_active: true, created_at: tgl.toISOString() },
      semester_berikutnya: { id: 's-2', id_tahun_ajaran: 'ta-1', kode_tahun_ajaran: '2026/2027', semester_ke: 2, nama: 'Genap', tgl_mulai: '2027-01-04', tgl_selesai: '2027-06-19', is_active: false, created_at: tgl.toISOString() },
      siswa_aktif_berrombel: 10, rapor_disetujui: 7, rapor_belum_selesai: 3,
      kurikulum_siap: true, interval_predikat_siap: true, rombel_tujuan: 0, jadwal_tujuan: 0, siap: false,
    };
    const svc = new TahunAjaranService(tenant('SD', { $queryRaw: async () => [{ hasil: raw }] }) as never);
    const res = await svc.kesiapanNaikSemester();
    expect(res.data.siap).toBe(false);
    expect(res.data.alasan_belum_siap[0]).toMatch(/3 dari 10 siswa aktif/);
  });

  it('naikSemester memverifikasi sandi dan ketikan nama lalu memanggil sp_naik_semester (K-14 / PRM-16)', async () => {
    const semTujuan = {
      id: 's-2', id_tahun_ajaran: 'ta-1', semester_ke: 2, nama: 'Semester Genap',
      tgl_mulai: new Date('2027-01-04'), tgl_selesai: new Date('2027-06-19'), is_active: true, created_at: tgl,
      tahun_ajaran: { kode: '2026/2027' },
    };
    let sql = '';
    const t = {
      ...tenant('SD', {
        semester: { findUnique: async () => semTujuan, findUniqueOrThrow: async () => semTujuan },
        $queryRaw: async (s: TemplateStringsArray) => {
          sql = s.join('?');
          return [{ hasil: { id_semester_lama: 's-1', id_semester_baru: 's-2', kenaikan: { DIPINDAH: 10 } } }];
        },
      }),
      yayasan: { user: { findUnique: async () => ({ password_hash: 'hash-ok', is_active: true, deleted_at: null }) } },
    };
    const pw = { verify: async (plain: string) => plain === 'Benar#2026' };
    const svc = new TahunAjaranService(t as never, pw as never);

    await expect(svc.naikSemester({ id_semester_tujuan: 's-2', konfirmasi_nama: '2026/2027 · Semester Genap', kata_sandi: 'Salah' }, admin, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.naikSemester({ id_semester_tujuan: 's-2', konfirmasi_nama: 'Salah Nama', kata_sandi: 'Benar#2026' }, admin, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);

    const okRes = await svc.naikSemester({ id_semester_tujuan: 's-2', konfirmasi_nama: '2026/2027 · Semester Genap', kata_sandi: 'Benar#2026' }, admin, aktor);
    expect(sql).toContain('sp_naik_semester');
    expect(okRes.data).toMatchObject({ id_semester_lama: 's-1', id_semester_baru: 's-2', kenaikan: { DIPINDAH: 10 } });
    expect(okRes.message).toContain('2026/2027 · Semester Genap');
  });
});

describe('RombelService', () => {
  const templateRombel = { findMany: async () => [{ nama_template: 'A' }, { nama_template: 'B' }] };
  const rombelPalsu = (r: Baris = {}) => ({
    id: 'r-1', id_kelas: 'k-1', id_semester: 's-1', id_wali_kelas: null, id_ruangan: null, id_kurikulum: 'kur-1', nama_rombel: '1-A',
    jumlah_siswa: 0, is_active: true, created_at: tgl, updated_at: tgl, kelas: { nama_kelas: 'Kelas 1', tingkat: '1', program_keahlian: null }, ...r,
  });

  it('GURU hanya melihat rombel yang diwalikan atau diajarnya; AJ tanpa saringan', async () => {
    const wheres: Baris[] = [];
    const rombel = { findMany: async (a: Baris) => { wheres.push(a.where); return []; }, count: async () => 0 };
    const svc = new RombelService(tenant('SD', { rombel }) as never);
    await svc.list({}, guru as never);
    await svc.list({}, admin as never);
    expect(wheres[0]).toEqual({ OR: [{ wali_kelas: { id_user: 'u-9' } }, { pengampu_mapel: { some: { guru: { id_user: 'u-9' } } } }] });
    expect(wheres[1]).toEqual({});
  });

  it('buat rombel: kelas nonaktif 409, nama ganda 409, hasil memuat id_kurikulum dari trigger', async () => {
    const dasar = {
      kelas: { findUnique: async () => ({ is_active: true, tingkat: '1', program_keahlian: null }) },
      semester: { findUnique: async () => ({ id: 's-1' }) },
      templateKelas: templateRombel,
    };
    const nonaktif = new RombelService(tenant('SD', { ...dasar, kelas: { findUnique: async () => ({ is_active: false, tingkat: '1', program_keahlian: null }) }, rombel: {} }) as never);
    await expect(nonaktif.buat({ id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '1-A' }, aktor)).rejects.toBeInstanceOf(ConflictException);
    const ganda = new RombelService(tenant('SD', { ...dasar, rombel: { findFirst: async () => ({ id: 'r-0' }) } }) as never);
    await expect(ganda.buat({ id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '1-A' }, aktor)).rejects.toThrow(/sudah ada/);
    const baik = new RombelService(tenant('SD', { ...dasar, rombel: { findFirst: async () => null, create: async () => rombelPalsu() } }) as never);
    const r = await baik.buat({ id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '1-A' }, aktor);
    expect(r.data).toMatchObject({ id_kurikulum: 'kur-1', nama_kelas: 'Kelas 1', tingkat: '1' });
  });

  it('ADM-12: ujung rombel wajib mengikuti template aktif (non-SMK dan SMK); ubah mempertahankan nama lama bila tidak diganti', async () => {
    const dasar = {
      kelas: { findUnique: async () => ({ is_active: true, tingkat: '7', program_keahlian: null }) },
      semester: { findUnique: async () => ({ id: 's-1' }) },
      templateKelas: templateRombel,
      rombel: { findFirst: async () => null, create: async (a: Baris) => rombelPalsu(a.data) },
    };
    const svc = new RombelService(tenant('SMP', dasar) as never);
    await expect(svc.buat({ id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '7-Z' }, aktor)).rejects.toMatchObject({ response: { message: [{ field: 'nama_rombel' }] } });
    await expect(svc.buat({ id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '7-A' }, aktor)).resolves.toBeDefined();

    const kosong = new RombelService(tenant('SMP', { ...dasar, templateKelas: { findMany: async () => [] } }) as never);
    await expect(kosong.buat({ id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '7-A' }, aktor)).rejects.toMatchObject({
      response: { message: [{ field: 'nama_rombel', message: expect.stringMatching(/Belum ada template rombel/) }] },
    });

    const smk = new RombelService(tenant('SMKTR', {
      ...dasar,
      kelas: { findUnique: async () => ({ is_active: true, tingkat: '10', program_keahlian: 'TKR' }) },
      templateKelas: { findMany: async () => [{ nama_template: '1' }] },
    }) as never);
    await expect(smk.buat({ id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '10-TKR-1' }, aktor)).resolves.toBeDefined();
    await expect(smk.buat({ id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '10-1' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);

    const svcUbah = new RombelService(tenant('SMP', {
      templateKelas: templateRombel,
      rombel: {
        findUnique: async () => rombelPalsu({ nama_rombel: '7-Lama', kelas: { nama_kelas: 'Kelas 7', tingkat: '7', program_keahlian: null } }),
        findFirst: async () => null,
        update: async (a: Baris) => rombelPalsu(a.data),
      },
    }) as never);
    await expect(svcUbah.ubah('r-1', { nama_rombel: '7-Lama', is_active: true }, aktor)).resolves.toBeDefined();
    await expect(svcUbah.ubah('r-1', { nama_rombel: '7-Z' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svcUbah.ubah('r-1', { nama_rombel: '7-B' }, aktor)).resolves.toBeDefined();
  });

  describe('setSiswa', () => {
    const buat = (o: { kapasitas?: number | null; siswa?: Baris[]; bentrok?: number; ada?: Baris[]; ganda?: Baris[]; selesai?: Date; disetujui?: number } = {}) => {
      const catatan: Baris = { dihapus: [], dikeluarkan: [], statusKeluar: undefined, dibuat: [], diubah: [], jumlah: undefined, sql: [], cekRapor: undefined };
      const svc = new RombelService(tenant('SD', {
        // Tiga query mentah dibedakan dari teks SQL-nya: kunci rombel, kunci siswa (BUG-015), cek nomor urut ganda (BUG-015).
        $queryRaw: async (sql: TemplateStringsArray) => {
          const q = sql.join('?');
          catatan.sql.push(q);
          if (q.includes('FROM rombel')) return [{ id_kelas: 'k-1', id_semester: 's-1' }];
          if (q.includes('FROM siswa')) return o.siswa ?? [];
          if (q.includes('GROUP BY nomor_urut')) return o.ganda ?? [];
          return [];
        },
        kelas: { findUniqueOrThrow: async () => ({ kapasitas: o.kapasitas === undefined ? 36 : o.kapasitas }) },
        semester: { findUnique: async () => ({ tgl_selesai: o.selesai ?? new Date('2099-12-31T00:00:00.000Z') }) },
        raporCatatan: { count: async (a: Baris) => { catatan.cekRapor = a.where; return o.disetujui ?? 0; } },
        penempatanSiswa: {
          count: async (a: Baris) => (a.where.status === 'AKTIF' && a.where.id_rombel === 'r-1' ? 2 : o.bentrok ?? 0),
          findMany: async () => o.ada ?? [],
          deleteMany: async (a: Baris) => { catatan.dihapus.push(...a.where.id.in); },
          updateMany: async (a: Baris) => { catatan.dikeluarkan.push(...a.where.id.in); catatan.statusKeluar = a.data.status; },
          createMany: async (a: Baris) => { catatan.dibuat.push(...a.data.map((d: Baris) => d.id_siswa)); },
          update: async (a: Baris) => { catatan.diubah.push(a.where.id); },
        },
        rombel: { update: async (a: Baris) => { catatan.jumlah = a.data.jumlah_siswa; } },
      }) as never);
      return { svc, catatan };
    };
    const a = '11111111-1111-1111-1111-111111111111';
    const b = '22222222-2222-2222-2222-222222222222';

    it('siswa ganda atau nomor urut ganda = 422 sebelum menyentuh database', async () => {
      const { svc } = buat();
      await expect(svc.setSiswa('r-1', { siswa: [{ id_siswa: a }, { id_siswa: a }] }, aktor)).rejects.toThrow(/lebih dari sekali/);
      await expect(svc.setSiswa('r-1', { siswa: [{ id_siswa: a, nomor_urut: 1 }, { id_siswa: b, nomor_urut: 1 }] }, aktor)).rejects.toThrow('Nomor urut ganda');
    });

    it('melebihi kapasitas kelas = 409; kapasitas null berarti tanpa batas', async () => {
      await expect(buat({ kapasitas: 1 }).svc.setSiswa('r-1', { siswa: [{ id_siswa: a }, { id_siswa: b }] }, aktor)).rejects.toThrow(/melebihi kapasitas kelas \(1\)/);
      const { svc } = buat({ kapasitas: null, siswa: [{ id: a, status_siswa: 'AKTIF' }, { id: b, status_siswa: 'AKTIF' }] });
      await expect(svc.setSiswa('r-1', { siswa: [{ id_siswa: a }, { id_siswa: b }] }, aktor)).resolves.toBeDefined();
    });

    it('siswa tidak ada, tidak aktif, atau sudah di rombel lain pada semester sama ditolak', async () => {
      await expect(buat({ siswa: [] }).svc.setSiswa('r-1', { siswa: [{ id_siswa: a }] }, aktor)).rejects.toThrow('1 siswa tidak ditemukan');
      await expect(buat({ siswa: [{ id: a, status_siswa: 'LULUS' }] }).svc.setSiswa('r-1', { siswa: [{ id_siswa: a }] }, aktor)).rejects.toThrow('berstatus tidak aktif');
      await expect(buat({ siswa: [{ id: a, status_siswa: 'AKTIF' }], bentrok: 1 }).svc.setSiswa('r-1', { siswa: [{ id_siswa: a }] }, aktor))
        .rejects.toThrow('sudah ditempatkan di rombel lain');
    });

    it('menambah yang baru, mengubah nomor urut, mengeluarkan yang tidak ada di daftar (status KELUAR, bukan dihapus), dan menghitung ulang jumlah', async () => {
      const { svc, catatan } = buat({
        siswa: [{ id: a, status_siswa: 'AKTIF' }, { id: b, status_siswa: 'AKTIF' }],
        ada: [
          { id: 'p-a', id_siswa: a, status: 'AKTIF', nomor_urut: 1 },
          { id: 'p-x', id_siswa: 'cccccccc-cccc-cccc-cccc-cccccccccccc', status: 'AKTIF', nomor_urut: 2 },
        ],
      });
      const r = await svc.setSiswa('r-1', { siswa: [{ id_siswa: a, nomor_urut: 5 }, { id_siswa: b, nomor_urut: 6 }] }, aktor);
      expect(catatan.dikeluarkan).toEqual(['p-x']);
      expect(catatan.statusKeluar).toBe('KELUAR');
      expect(catatan.dihapus).toEqual([]);
      expect(catatan.dibuat).toEqual([b]);
      expect(catatan.diubah).toEqual(['p-a']);
      expect(r.data).toEqual({ id_rombel: 'r-1', jumlah_siswa: 2, ditambah: 1, diubah: 1, dikeluarkan: 1 });
      expect(catatan.jumlah).toBe(2);
    });

    it('BUG-078: riwayat penempatan tidak pernah dihapus: tidak ada deleteMany walau semua siswa dikeluarkan', async () => {
      const { svc, catatan } = buat({
        ada: [{ id: 'p-a', id_siswa: a, status: 'AKTIF', nomor_urut: 1 }, { id: 'p-b', id_siswa: b, status: 'AKTIF', nomor_urut: 2 }],
      });
      const r = await svc.setSiswa('r-1', { siswa: [] }, aktor);
      expect(catatan.dihapus).toEqual([]);
      expect(catatan.dikeluarkan.sort()).toEqual(['p-a', 'p-b']);
      expect(catatan.statusKeluar).toBe('KELUAR');
      expect(r.data.dikeluarkan).toBe(2);
    });

    it('BUG-078: siswa yang pernah KELUAR lalu dimasukkan lagi memakai baris lama dan menjadi AKTIF kembali (bukan baris ganda)', async () => {
      const { svc, catatan } = buat({
        siswa: [{ id: a, status_siswa: 'AKTIF' }],
        ada: [{ id: 'p-a', id_siswa: a, status: 'KELUAR', nomor_urut: 3 }],
      });
      await svc.setSiswa('r-1', { siswa: [{ id_siswa: a }] }, aktor);
      expect(catatan.dibuat).toEqual([]);
      expect(catatan.diubah).toEqual(['p-a']);
    });

    it('BUG-078: rombel semester yang sudah berakhir dikunci (409), semester yang berakhir hari ini atau mendatang masih boleh', async () => {
      const lampau = buat({ selesai: new Date(Date.now() - 10 * 24 * 3600 * 1000), ada: [{ id: 'p-a', id_siswa: a, status: 'AKTIF', nomor_urut: 1 }] });
      await expect(lampau.svc.setSiswa('r-1', { siswa: [] }, aktor)).rejects.toThrow(/sudah berakhir; daftar anggotanya adalah riwayat/);
      expect(lampau.catatan.dikeluarkan).toEqual([]);
      const hariIni = buat({ selesai: new Date(), ada: [{ id: 'p-a', id_siswa: a, status: 'AKTIF', nomor_urut: 1 }] });
      await expect(hariIni.svc.setSiswa('r-1', { siswa: [] }, aktor)).resolves.toBeDefined();
    });

    it('BUG-078: siswa yang dikeluarkan tetapi sudah punya rapor DISETUJUI di rombel ini ditolak 409, dicek hanya untuk yang dikeluarkan', async () => {
      const { svc, catatan } = buat({
        siswa: [{ id: a, status_siswa: 'AKTIF' }], disetujui: 1,
        ada: [{ id: 'p-a', id_siswa: a, status: 'AKTIF', nomor_urut: 1 }, { id: 'p-x', id_siswa: 'cccccccc-cccc-cccc-cccc-cccccccccccc', status: 'AKTIF', nomor_urut: 2 }],
      });
      await expect(svc.setSiswa('r-1', { siswa: [{ id_siswa: a }] }, aktor)).rejects.toThrow(/1 siswa yang dikeluarkan sudah punya rapor DISETUJUI/);
      expect(catatan.cekRapor).toEqual({ id_rombel: 'r-1', id_siswa: { in: ['cccccccc-cccc-cccc-cccc-cccccccccccc'] }, status_rapor: 'DISETUJUI' });
      expect(catatan.dikeluarkan).toEqual([]);
    });

    it('BUG-078: tanpa siswa yang dikeluarkan, rapor tidak diperiksa sama sekali', async () => {
      const { svc, catatan } = buat({ siswa: [{ id: a, status_siswa: 'AKTIF' }], ada: [{ id: 'p-a', id_siswa: a, status: 'AKTIF', nomor_urut: 1 }] });
      await svc.setSiswa('r-1', { siswa: [{ id_siswa: a }] }, aktor);
      expect(catatan.cekRapor).toBeUndefined();
    });

    it('rombel tidak ada = 404', async () => {
      const svc = new RombelService(tenant('SD', { $queryRaw: async () => [] }) as never);
      await expect(svc.setSiswa('r-x', { siswa: [] }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('BUG-015: baris siswa dikunci urut id sebelum cek bentrok rombel lain', async () => {
      const { svc, catatan } = buat({ siswa: [{ id: a, status_siswa: 'AKTIF' }] });
      await svc.setSiswa('r-1', { siswa: [{ id_siswa: a }] }, aktor);
      const kunci = (catatan.sql as string[]).find((q) => q.includes('FROM siswa'));
      expect(kunci).toMatch(/ORDER BY id FOR UPDATE/);
    });

    it('BUG-015: nomor urut baru yang sama dengan nomor siswa lama (tidak dikirim) = 422, transaksi dibatalkan', async () => {
      const { svc } = buat({
        siswa: [{ id: a, status_siswa: 'AKTIF' }, { id: b, status_siswa: 'AKTIF' }],
        ada: [{ id: 'p-a', id_siswa: a, status: 'AKTIF', nomor_urut: 1 }],
        ganda: [{ nomor_urut: 1 }],
      });
      await expect(svc.setSiswa('r-1', { siswa: [{ id_siswa: a }, { id_siswa: b, nomor_urut: 1 }] }, aktor))
        .rejects.toThrow('Nomor urut ganda di rombel ini: 1');
    });
  });

  describe('detail dan anggota (USL-025)', () => {
    it('GET /rombel/:id: GURU di luar rombelnya 404; AJ tanpa saringan', async () => {
      const wheres: Baris[] = [];
      const rombel = { findFirst: async (q: Baris) => { wheres.push(q.where); return q.where.OR ? null : rombelPalsu(); } };
      const svc = new RombelService(tenant('SD', { rombel }) as never);
      await expect(svc.detail('r-1', guru as never)).rejects.toBeInstanceOf(NotFoundException);
      expect(wheres[0]).toMatchObject({ id: 'r-1', OR: [{ wali_kelas: { id_user: 'u-9' } }, { pengampu_mapel: { some: { guru: { id_user: 'u-9' } } } }] });
      const r = await svc.detail('r-1', admin as never);
      expect(r.data).toMatchObject({ id: 'r-1', nama_kelas: 'Kelas 1' });
      expect(wheres[1]).toEqual({ id: 'r-1' });
    });

    it('GET /rombel/:id/siswa: bawaan hanya AKTIF, urut nomor_urut (kosong di akhir) lalu nama, bentuk AnggotaRombel', async () => {
      const kueri: Baris[] = [];
      const svc = new RombelService(tenant('SD', {
        rombel: { findFirst: async () => rombelPalsu() },
        penempatanSiswa: {
          findMany: async (q: Baris) => {
            kueri.push(q);
            return [{ id: 'p-1', id_siswa: 's-1', nomor_urut: 1, status: 'AKTIF', siswa: { nisn: '0012345678', nis: '1001', nama_lengkap: 'Ani', jenis_kelamin: 'P', status_siswa: 'AKTIF' } }];
          },
        },
      }) as never);
      const r = await svc.anggota('r-1', {}, admin as never);
      expect(kueri[0].where).toEqual({ id_rombel: 'r-1', status: 'AKTIF', siswa: { deleted_at: null } });
      expect(kueri[0].orderBy[0]).toEqual({ nomor_urut: { sort: 'asc', nulls: 'last' } });
      expect(r.data).toEqual([{
        id_penempatan: 'p-1', id_siswa: 's-1', nisn: '0012345678', nis: '1001', nama_lengkap: 'Ani', jenis_kelamin: 'P',
        status_siswa: 'AKTIF', nomor_urut: 1, status_penempatan: 'AKTIF',
      }]);
      await svc.anggota('r-1', { status: 'KELUAR' }, admin as never);
      expect(kueri[1].where.status).toBe('KELUAR');
    });

    it('GET /rombel/:id/siswa untuk rombel di luar akses GURU = 404 tanpa membaca penempatan', async () => {
      let dibaca = false;
      const svc = new RombelService(tenant('SD', {
        rombel: { findFirst: async () => null },
        penempatanSiswa: { findMany: async () => { dibaca = true; return []; } },
      }) as never);
      await expect(svc.anggota('r-1', {}, guru as never)).rejects.toBeInstanceOf(NotFoundException);
      expect(dibaca).toBe(false);
    });
  });

  describe('role WALI_KELAS dari penugasan (BUG-012)', () => {
    /** Mencatat SQL $executeRaw ke schema_yayasan.user_roles beserta parameternya. */
    const buatSvc = (o: { rombelLain?: number; lama?: Baris } = {}) => {
      const sql: { q: string; p: unknown[] }[] = [];
      const svc = new RombelService(tenant('SD', {
        $executeRaw: async (s: TemplateStringsArray, ...p: unknown[]) => { sql.push({ q: s.join('?'), p }); return 1; },
        kelas: { findUnique: async () => ({ is_active: true, tingkat: '1', program_keahlian: null }) },
        semester: { findUnique: async () => ({ id: 's-1' }) },
        templateKelas: templateRombel,
        guru: {
          findFirst: async (q: Baris) => ({ is_active: true, id_user: `akun-${q.where.id}` }),
          findUnique: async (q: Baris) => ({ id_user: `akun-${q.where.id}` }),
        },
        rombel: {
          findFirst: async () => null,
          findUnique: async () => rombelPalsu(o.lama ?? { id_wali_kelas: 'g-lama' }),
          create: async () => rombelPalsu({ id_wali_kelas: 'g-baru' }),
          update: async () => rombelPalsu({ id_wali_kelas: 'g-baru' }),
          count: async () => o.rombelLain ?? 0,
        },
      }) as never);
      return { svc, sql };
    };
    const beri = (s: { q: string }) => s.q.includes('INSERT INTO schema_yayasan.user_roles') && s.q.includes("'WALI_KELAS'");
    const cabut = (s: { q: string }) => s.q.includes('DELETE FROM schema_yayasan.user_roles') && s.q.includes("'WALI_KELAS'");

    it('buat rombel dengan wali memberi WALI_KELAS jenjang aktif ke akun guru itu', async () => {
      const { svc, sql } = buatSvc();
      await svc.buat({ id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '1-A', id_wali_kelas: 'g-baru' }, aktor);
      expect(sql.filter(beri)).toHaveLength(1);
      expect(sql.find(beri)?.p).toEqual(['akun-g-baru', 'SD']);
    });

    it('buat rombel tanpa wali tidak menyentuh user_roles', async () => {
      const { svc, sql } = buatSvc();
      await svc.buat({ id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '1-A' }, aktor);
      expect(sql).toEqual([]);
    });

    it('ganti wali: wali baru diberi, wali lama dicabut bila tidak mewalikan rombel lain', async () => {
      const { svc, sql } = buatSvc({ rombelLain: 0 });
      await svc.ubah('r-1', { id_wali_kelas: 'g-baru' }, aktor);
      expect(sql.find(beri)?.p).toEqual(['akun-g-baru', 'SD']);
      expect(sql.find(cabut)?.p).toEqual(['akun-g-lama', 'SD']);
    });

    it('ganti wali: wali lama yang masih mewalikan rombel lain tetap WALI_KELAS', async () => {
      const { svc, sql } = buatSvc({ rombelLain: 1 });
      await svc.ubah('r-1', { id_wali_kelas: 'g-baru' }, aktor);
      expect(sql.filter(beri)).toHaveLength(1);
      expect(sql.filter(cabut)).toHaveLength(0);
    });

    it('wali yang sama dikirim ulang: role dipulihkan (idempoten), tidak ada yang dicabut', async () => {
      const { svc, sql } = buatSvc({ lama: { id_wali_kelas: 'g-baru' } });
      await svc.ubah('r-1', { id_wali_kelas: 'g-baru' }, aktor);
      expect(sql.filter(beri)).toHaveLength(1);
      expect(sql.filter(cabut)).toHaveLength(0);
    });

    it('ubah tanpa id_wali_kelas tidak menyentuh user_roles', async () => {
      const { svc, sql } = buatSvc();
      await svc.ubah('r-1', { nama_rombel: '1-A' }, aktor);
      expect(sql).toEqual([]);
    });

    it('role atau unit referensi tidak ada (insert 0 baris dan belum dimiliki) = 500, bukan diam', async () => {
      const svc = new RombelService(tenant('SD', {
        $executeRaw: async () => 0,
        $queryRaw: async () => [{ n: 0 }],
        kelas: { findUnique: async () => ({ is_active: true, tingkat: '1', program_keahlian: null }) },
        semester: { findUnique: async () => ({ id: 's-1' }) },
        templateKelas: templateRombel,
        guru: { findFirst: async () => ({ is_active: true, id_user: 'akun-1' }) },
        rombel: { findFirst: async () => null, create: async () => rombelPalsu() },
      }) as never);
      await expect(svc.buat({ id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '1-A', id_wali_kelas: 'g-1' }, aktor))
        .rejects.toThrow(/WALI_KELAS atau unit SD belum ada/);
    });
  });
});

describe('RombelService.ubah: mengosongkan wali kelas (bug ditemukan 2026-11-18)', () => {
  const tgl2 = new Date('2026-11-18T00:00:00.000Z');
  const siapkan = (jumlahRombelLain: number) => {
    const raw: string[] = [];
    const lama = { id: 'r-1', id_kelas: 'k-1', id_semester: 's-1', id_wali_kelas: 'g-lama', id_ruangan: null, nama_rombel: '1-A', kelas: { tingkat: '1', program_keahlian: null } };
    const tabel = {
      $executeRaw: async (q: TemplateStringsArray) => { raw.push(q.join('?')); return 1; },
      templateKelas: { findMany: async () => [{ nama_template: 'A' }, { nama_template: 'B' }] },
      rombel: {
        findUnique: async () => lama,
        findFirst: async () => null,
        count: async () => jumlahRombelLain,
        update: async (a: Baris) => ({
          ...lama, ...a.data, id_kurikulum: 'kur-1', jumlah_siswa: 0, is_active: true, created_at: tgl2, updated_at: tgl2,
          kelas: { nama_kelas: 'Kelas 1', tingkat: '1' },
        }),
      },
      guru: { findUnique: async () => ({ id_user: 'u-lama' }) },
    };
    return { raw, svc: new RombelService(tenant('SD', tabel) as never) };
  };
  const cabut = (raw: string[]) => raw.filter((q) => q.includes('DELETE FROM schema_yayasan.user_roles')).length;

  it('id_wali_kelas null: wali dilepas dan role WALI_KELAS wali lama dicabut', async () => {
    const { raw, svc } = siapkan(0);
    const r = await svc.ubah('r-1', { id_wali_kelas: null }, aktor);
    expect(r.data).toMatchObject({ id_wali_kelas: null });
    expect(cabut(raw)).toBe(1);
  });

  it('wali lama masih mewalikan rombel lain: role tidak dicabut', async () => {
    const { raw, svc } = siapkan(1);
    await svc.ubah('r-1', { id_wali_kelas: null }, aktor);
    expect(cabut(raw)).toBe(0);
  });

  it('id_wali_kelas tidak dikirim: wali dan role tidak disentuh', async () => {
    const { raw, svc } = siapkan(0);
    await svc.ubah('r-1', { nama_rombel: '1-B' }, aktor);
    expect(cabut(raw)).toBe(0);
  });
});

describe('RombelService: akun sekretaris kelas (KEP-25)', () => {
  const tglS = new Date('2026-07-01T00:00:00Z');
  const palsu = (r: Baris = {}) => ({
    id: 'r-1', id_kelas: 'k-1', id_semester: 's-1', id_wali_kelas: null, id_user_sekretaris: null, id_ruangan: null, id_kurikulum: 'kur-1',
    nama_rombel: '1-A', jumlah_siswa: 0, is_active: true, created_at: tglS, updated_at: tglS, kelas: { nama_kelas: 'Kelas 1', tingkat: '1' }, ...r,
  });
  /** `akun` = hasil pemeriksaan akun di schema_yayasan; `lain` = rombel lain semester sama yang sudah memakai akun itu. */
  const siapkan = (o: { akun?: Baris | null; lain?: Baris | null; lama?: Baris; dipakai?: number } = {}) => {
    const sql: { q: string; p: unknown[] }[] = [];
    let data: Baris = {};
    const svc = new RombelService(tenant('SD', {
      $executeRaw: async (s: TemplateStringsArray, ...p: unknown[]) => { sql.push({ q: s.join('?'), p }); return 1; },
      $queryRaw: async () => (o.akun === null ? [] : [o.akun ?? { is_active: true, akses: true, role_lain: false }]),
      kelas: { findUnique: async () => ({ is_active: true, tingkat: '1', program_keahlian: null }) },
      semester: { findUnique: async () => ({ id: 's-1' }) },
      templateKelas: { findMany: async () => [{ nama_template: 'A' }, { nama_template: 'B' }] },
      rombel: {
        findFirst: async (a: Baris) => (a.where.id_user_sekretaris ? (o.lain ?? null) : null),
        findUnique: async () => palsu(o.lama ?? {}),
        create: async (a: Baris) => { data = a.data; return palsu(a.data); },
        update: async (a: Baris) => { data = a.data; return palsu(a.data); },
        count: async () => o.dipakai ?? 0,
      },
    }) as never);
    return { svc, sql, data: () => data };
  };
  const beri = (s: { q: string }) => s.q.includes('INSERT INTO schema_yayasan.user_roles') && s.q.includes("'SEKRETARIS_KELAS'");
  const cabut = (s: { q: string }) => s.q.includes('DELETE FROM schema_yayasan.user_roles') && s.q.includes("'SEKRETARIS_KELAS'");

  it('buat rombel dengan akun sekretaris: kolom terisi dan role SEKRETARIS_KELAS jenjang aktif diberikan', async () => {
    const { svc, sql, data } = siapkan();
    const r = await svc.buat({ id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '1-A', id_user_sekretaris: 'akun-sek' }, aktor);
    expect(data()).toMatchObject({ id_user_sekretaris: 'akun-sek' });
    expect(r.data).toMatchObject({ id_user_sekretaris: 'akun-sek' });
    expect(sql.find(beri)?.p).toEqual(['akun-sek', 'SD']);
  });

  it('akun dengan peran lain, nonaktif, atau di luar jenjang ditolak; akun yang sudah dipakai rombel lain = 409', async () => {
    const dto = { id_kelas: 'k-1', id_semester: 's-1', nama_rombel: '1-A', id_user_sekretaris: 'akun-sek' };
    await expect(siapkan({ akun: { is_active: true, akses: true, role_lain: true } }).svc.buat(dto, aktor)).rejects.toThrow(/akun khusus/);
    await expect(siapkan({ akun: { is_active: false, akses: true, role_lain: false } }).svc.buat(dto, aktor)).rejects.toBeInstanceOf(ConflictException);
    await expect(siapkan({ akun: null }).svc.buat(dto, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(siapkan({ lain: { nama_rombel: '1-B' } }).svc.buat(dto, aktor)).rejects.toThrow(/sekretaris rombel 1-B/);
  });

  it('ganti akun: role diberikan ke akun baru dan dicabut dari akun lama yang tidak dipakai rombel lain', async () => {
    const { svc, sql } = siapkan({ lama: { id_user_sekretaris: 'akun-lama' }, dipakai: 0 });
    await svc.ubah('r-1', { id_user_sekretaris: 'akun-baru' }, aktor);
    expect(sql.find(beri)?.p).toEqual(['akun-baru', 'SD']);
    expect(sql.find(cabut)?.p).toEqual(['akun-lama', 'SD']);
  });

  it('null = lepas akun (role dicabut); tidak dikirim = tidak menyentuh akun dan role', async () => {
    const lepas = siapkan({ lama: { id_user_sekretaris: 'akun-lama' }, dipakai: 0 });
    await lepas.svc.ubah('r-1', { id_user_sekretaris: null }, aktor);
    expect(lepas.data()).toMatchObject({ id_user_sekretaris: null });
    expect(lepas.sql.filter(cabut)).toHaveLength(1);

    const diam = siapkan({ lama: { id_user_sekretaris: 'akun-lama' } });
    await diam.svc.ubah('r-1', { nama_rombel: '1-B' }, aktor);
    expect(diam.data().id_user_sekretaris).toBeUndefined();
    expect(diam.sql).toEqual([]);
  });
});
