import { ConflictException, NotFoundException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang } from '@siakad/shared-types';
import { AkunSiswaService } from './akun-siswa.service';
import { OrangTuaService } from './orang-tua.service';
import { SiswaService } from './siswa.service';
import { bentrokUnik, parseTanggal } from './tanggal';

// Tabel palsu di test: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'] };
const tgl = new Date('2026-11-07T00:00:00.000Z');
const orang = (role: string, sub = 'u-1') => ({ sub, jenjang: ['SD'] as Jenjang[], roles: [{ role: role as never, jenjang: 'SD' as Jenjang }] });

/** TenantPrisma palsu: `transaksi` meneruskan `tx` yang sama dengan `db`. */
function tenant(tabel: Baris, jenjang: Jenjang = 'SD') {
  const tx = { $executeRaw: async () => 1, $queryRaw: async () => [], ...tabel };
  return { jenjang, db: tx, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
}
const siswaBaris = (o: Baris = {}) => ({
  id: 's-1', id_user: 'usr-1', nisn: '0012345678', nis: '1001', nama_lengkap: 'Budi', nama_panggilan: null, tempat_lahir: null,
  tanggal_lahir: new Date('2018-09-16'), jenis_kelamin: 'L', agama: null, alamat: null, kode_wilayah: null, no_hp: null, email: null,
  status_siswa: 'AKTIF', tahun_masuk: '2025', atribut_spesifik: {}, created_at: tgl, updated_at: tgl, siswa_ortu: [], ...o,
});
const dto = { nisn: '0012345678', nis: '1001', nama_lengkap: 'Budi', tanggal_lahir: '2018-09-16', tahun_masuk: '2025', jenis_kelamin: 'L' };
const buatSvc = (t: Baris, akun?: Partial<AkunSiswaService>, jenjang: Jenjang = 'SD') =>
  new SiswaService(tenant(t, jenjang) as never, (akun ?? { buat: async () => 'usr-1', ubahProfil: async () => {}, cabut: async () => {} }) as never);

describe('tanggal', () => {
  it('menolak tanggal yang tidak ada di kalender', () => {
    expect(parseTanggal('2026-02-31')).toBeNull();
    expect(parseTanggal('2024-02-29')).toEqual(new Date('2024-02-29T00:00:00.000Z'));
    expect(parseTanggal('16-09-2013')).toBeNull();
  });
  it('bentrokUnik mengenali P2002 dan 23505 dari raw SQL', () => {
    expect(bentrokUnik({ code: 'P2002' })).toBe(true);
    expect(bentrokUnik({ code: 'P2010', meta: { code: '23505' } })).toBe(true);
    expect(bentrokUnik(new Error('x'))).toBe(false);
  });
});

describe('SiswaService.buat', () => {
  const kosong = { siswa: { findFirst: async () => null, create: async (a: Baris) => siswaBaris(a.data) } };

  it('tanggal lahir mustahil, di masa depan, atau di luar usia sekolah per jenjang ditolak 422 (BUG-076 / K-07)', async () => {
    await expect(buatSvc(kosong).buat({ ...dto, tanggal_lahir: '2018-02-31' }, aktor)).rejects.toThrow(/tidak ada di kalender/);
    await expect(buatSvc(kosong).buat({ ...dto, tanggal_lahir: '2999-01-01' }, aktor)).rejects.toThrow(/masa depan/);
    // Bayi berumur 2 hari pada 2026-11-23, kakek lahir 1900, tahun masuk sebelum tahun lahir
    await expect(buatSvc(kosong).buat({ ...dto, tanggal_lahir: '2026-11-21', tahun_masuk: '2026' }, aktor)).rejects.toThrow(/terlalu muda/);
    await expect(buatSvc(kosong).buat({ ...dto, tanggal_lahir: '1900-01-01', tahun_masuk: '2026' }, aktor)).rejects.toThrow(/melampaui batas wajar/);
    await expect(buatSvc(kosong).buat({ ...dto, tanggal_lahir: '2020-05-01', tahun_masuk: '1995' }, aktor)).rejects.toThrow(/sesudah tahun masuk/);
    // Batas tepat SD (5,5–12 th pada 1 Juli 2026: 2014-07-01 s.d. 2021-01-01)
    await expect(buatSvc(kosong).buat({ ...dto, tanggal_lahir: '2021-01-02', tahun_masuk: '2026' }, aktor)).rejects.toThrow(/terlalu muda/);
    await expect(buatSvc(kosong).buat({ ...dto, tanggal_lahir: '2021-01-01', tahun_masuk: '2026' }, aktor)).resolves.toBeDefined();
    await expect(buatSvc(kosong).buat({ ...dto, tanggal_lahir: '2014-07-01', tahun_masuk: '2026' }, aktor)).resolves.toBeDefined();
    await expect(buatSvc(kosong).buat({ ...dto, tanggal_lahir: '2014-06-30', tahun_masuk: '2026' }, aktor)).rejects.toThrow(/melampaui batas wajar/);
    // Batas SMP (11–15 th) dan SMA (14–21 th)
    await expect(buatSvc(kosong, undefined, 'SMP').buat({ ...dto, tanggal_lahir: '2016-01-01', tahun_masuk: '2026' }, aktor)).rejects.toThrow(/terlalu muda/);
    await expect(buatSvc(kosong, undefined, 'SMP').buat({ ...dto, tanggal_lahir: '2013-05-01', tahun_masuk: '2026' }, aktor)).resolves.toBeDefined();
    await expect(buatSvc(kosong, undefined, 'SMA').buat({ ...dto, tanggal_lahir: '2010-05-01', tahun_masuk: '2026' }, aktor)).resolves.toBeDefined();
    await expect(buatSvc(kosong, undefined, 'SMA').buat({ ...dto, tanggal_lahir: '2004-06-30', tahun_masuk: '2026' }, aktor)).rejects.toThrow(/melampaui batas wajar/);
  });

  it('atribut_spesifik melebihi 8 KB ditolak 422', async () => {
    await expect(buatSvc(kosong).buat({ ...dto, atribut_spesifik: { x: 'a'.repeat(9000) } }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('NISN dan NIS ganda 409 tanpa membuat akun', async () => {
    let akunDibuat = false;
    const akun = { buat: async () => { akunDibuat = true; return 'usr-1'; } };
    await expect(buatSvc({ siswa: { findFirst: async (a: Baris) => (a.where.nisn ? { id: 's-0' } : null) } }, akun).buat(dto, aktor)).rejects.toThrow('NISN sudah terdaftar');
    await expect(buatSvc({ siswa: { findFirst: async (a: Baris) => (a.where.nis ? { id: 's-0' } : null) } }, akun).buat(dto, aktor)).rejects.toThrow('NIS sudah dipakai');
    expect(akunDibuat).toBe(false);
  });

  it('kode_wilayah yang bukan desa 422', async () => {
    const svc = buatSvc({ ...kosong, $queryRaw: async () => [] });
    await expect(svc.buat({ ...dto, kode_wilayah: '99.99.99.9999' }, aktor)).rejects.toThrow('kode_wilayah tidak ditemukan');
  });

  it('berhasil: akun dibuat dengan username NISN, siswa memakai id_user akun, status AKTIF', async () => {
    let dipakai: Baris = {};
    const svc = buatSvc(kosong, { buat: async (_tx: never, p: Baris) => { dipakai = p; return 'usr-9'; } });
    const r = await svc.buat({ ...dto, email: 'Budi@Contoh.ID' }, aktor);
    expect(dipakai).toMatchObject({ jenjang: 'SD', nisn: '0012345678', nama_lengkap: 'Budi' });
    expect(r.data).toMatchObject({ id_user: 'usr-9', nisn: '0012345678', status_siswa: 'AKTIF', tanggal_lahir: '2018-09-16', email: 'budi@contoh.id' });
    expect(r.message).toBe('Siswa dibuat');
  });

  it('balapan: unique index (P2002) dijawab 409', async () => {
    const svc = buatSvc({ siswa: { findFirst: async () => null, create: async () => { throw { code: 'P2002' }; } } });
    await expect(svc.buat(dto, aktor)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('SiswaService hak baca', () => {
  const wheres: Baris[] = [];
  const db = {
    siswa: { findMany: async (a: Baris) => { wheres.push(a.where); return []; }, count: async () => 0, findFirst: async (a: Baris) => { wheres.push(a.where); return null; } },
    semester: { findFirst: async () => ({ id: 'sem-aktif' }) },
    penempatanSiswa: { findMany: async () => [] },
  };

  it('GURU dan WALI_KELAS dibatasi ke rombel yang diwalikan atau diajar; AJ, KS, BK tanpa batas', async () => {
    wheres.length = 0;
    const svc = buatSvc(db);
    await svc.list({}, orang('GURU', 'u-9') as never);
    await svc.list({}, orang('ADMIN_JENJANG') as never);
    await svc.list({}, orang('KEPALA_SEKOLAH') as never);
    expect(wheres[0].AND).toEqual([{ penempatan_siswa: { some: { status: 'AKTIF', rombel: { OR: [{ wali_kelas: { id_user: 'u-9' } }, { pengampu_mapel: { some: { guru: { id_user: 'u-9' } } } }] } } } }]);
    expect(wheres[1].AND).toBeUndefined();
    expect(wheres[2].AND).toBeUndefined();
    expect(wheres[0].deleted_at).toBeNull();
  });

  it('detail di luar jangkauan guru dijawab 404 (tidak membocorkan keberadaan)', async () => {
    await expect(buatSvc(db).detail('s-1', orang('GURU', 'u-9') as never)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('pencarian q: nama (insensitive), awalan NISN dan NIS; id_rombel hanya penempatan AKTIF', async () => {
    wheres.length = 0;
    await buatSvc(db).list({ q: 'bud', id_rombel: 'r-1' }, orang('ADMIN_JENJANG') as never);
    expect(wheres[0].OR).toEqual([{ nama_lengkap: { contains: 'bud', mode: 'insensitive' } }, { nisn: { startsWith: 'bud' } }, { nis: { startsWith: 'bud' } }]);
    expect(wheres[0].AND).toEqual([{ penempatan_siswa: { some: { id_rombel: 'r-1', status: 'AKTIF' } } }]);
  });

  it('PRM-08: filter tahun masuk, jenis kelamin, agama (tanpa beda huruf besar), tingkat penempatan AKTIF, dan status', async () => {
    wheres.length = 0;
    await buatSvc(db).list({ tahun_masuk: '2024', jenis_kelamin: 'P', agama: 'ISLAM', tingkat: '10', status_siswa: 'AKTIF' }, orang('ADMIN_JENJANG') as never);
    expect(wheres[0]).toMatchObject({ tahun_masuk: '2024', jenis_kelamin: 'P', status_siswa: 'AKTIF', agama: { equals: 'ISLAM', mode: 'insensitive' } });
    expect(wheres[0].AND).toEqual([{ penempatan_siswa: { some: { status: 'AKTIF', rombel: { kelas: { tingkat: '10' } } } } }]);
  });

  it('BUG-077: belum_berrombel = siswa AKTIF tanpa penempatan AKTIF di semester aktif (bawaan) atau semester yang dipilih', async () => {
    wheres.length = 0;
    await buatSvc(db).list({ belum_berrombel: true }, orang('STAF_TU') as never);
    await buatSvc(db).list({ belum_berrombel: true, id_semester: 'sem-lain' }, orang('STAF_TU') as never);
    expect(wheres[0].AND).toEqual([{ status_siswa: 'AKTIF' }, { NOT: { penempatan_siswa: { some: { status: 'AKTIF', rombel: { id_semester: 'sem-aktif' } } } } }]);
    expect(wheres[1].AND).toEqual([{ status_siswa: 'AKTIF' }, { NOT: { penempatan_siswa: { some: { status: 'AKTIF', rombel: { id_semester: 'sem-lain' } } } } }]);
  });

  it('BUG-077: penanda rombel_aktif memuat nama rombel semester aktif, null bila belum berrombel', async () => {
    const baris = [siswaBaris({ id: 's-1' }), siswaBaris({ id: 's-2' })];
    const r = await buatSvc({
      siswa: { findMany: async () => baris, count: async () => 2 },
      semester: { findFirst: async () => ({ id: 'sem-aktif' }) },
      penempatanSiswa: { findMany: async () => [{ id_siswa: 's-1', rombel: { nama_rombel: '10-TR-A' } }] },
    }).list({}, orang('ADMIN_JENJANG') as never);
    expect(r.data?.map((s) => s.rombel_aktif)).toEqual(['10-TR-A', null]);
  });

  it('GET /siswa/me: tanpa baris siswa untuk akun ini = 404', async () => {
    await expect(buatSvc(db).saya(orang('SISWA', 'u-5') as never)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('SiswaService.ubah dan hapus', () => {
  it('NIS milik siswa lain = 409; siswa tidak ada = 404', async () => {
    const lama = siswaBaris();
    await expect(buatSvc({ siswa: { findFirst: async (a: Baris) => (a.where.id === 's-1' ? lama : { id: 's-lain' }) } }).ubah('s-1', { nis: '2002' }, aktor)).rejects.toThrow('NIS sudah dipakai');
    await expect(buatSvc({ siswa: { findFirst: async () => null } }).ubah('s-x', {}, aktor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('ubah hanya tahun_masuk atau tanggal_lahir menjadi tidak wajar ditolak 422 (BUG-076)', async () => {
    const lama = siswaBaris({ tanggal_lahir: new Date('2018-09-16'), tahun_masuk: '2025' });
    const svc = buatSvc({ siswa: { findFirst: async () => lama, update: async (a: Baris) => ({ ...lama, ...a.data }) } });
    await expect(svc.ubah('s-1', { tahun_masuk: '2015' }, aktor)).rejects.toThrow(/sesudah tahun masuk/);
    await expect(svc.ubah('s-1', { tahun_masuk: '2020' }, aktor)).rejects.toThrow(/terlalu muda/);
    await expect(svc.ubah('s-1', { tanggal_lahir: '1990-01-01' }, aktor)).rejects.toThrow(/melampaui batas wajar/);
  });

  it('ubahStatus: mengubah status siswa (termasuk DIKELUARKAN), menyelaraskan penempatan AKTIF, menyinkronkan mutasi KELUAR, dan mencatat alasan', async () => {
    const catatan: Baris = { statusSiswa: undefined, statusPenempatan: undefined, jumlah: {}, alasan: undefined, mutasiDibuat: [] };
    const svc = buatSvc({
      $executeRaw: async (_tpl: TemplateStringsArray, ...vals: unknown[]) => { catatan.alasan = vals[0]; return 1; },
      siswa: {
        findFirst: async () => siswaBaris(),
        update: async (a: Baris) => { catatan.statusSiswa = a.data.status_siswa; return siswaBaris({ status_siswa: a.data.status_siswa }); },
      },
      semester: { findFirst: async () => ({ id: 'sem-aktif' }) },
      mutasiSiswa: { create: async (a: Baris) => { catatan.mutasiDibuat.push(a.data); return a.data; } },
      penempatanSiswa: {
        findMany: async () => [{ id_rombel: 'r-1' }],
        updateMany: async (a: Baris) => { catatan.statusPenempatan = a.data.status; },
        count: async () => 12,
      },
      rombel: { update: async (a: Baris) => { catatan.jumlah[a.where.id] = a.data.jumlah_siswa; } },
    });
    const r = await svc.ubahStatus('s-1', { status_siswa: 'DIKELUARKAN', alasan: 'Pelanggaran berat' }, aktor);
    expect(catatan.statusSiswa).toBe('DIKELUARKAN');
    expect(catatan.statusPenempatan).toBe('KELUAR');
    expect(catatan.jumlah).toEqual({ 'r-1': 12 });
    expect(catatan.alasan).toBe('Pelanggaran berat');
    expect(catatan.mutasiDibuat).toHaveLength(1);
    expect(catatan.mutasiDibuat[0]).toMatchObject({
      id_siswa: 's-1',
      id_semester: 'sem-aktif',
      jenis: 'KELUAR',
      alasan: 'Pelanggaran berat',
    });
    expect(r.message).toBe('Status siswa diubah menjadi Dikeluarkan');
  });

  it('ubahStatus: mengubah antar status keluar memperbarui mutasi KELUAR terakhir (tanpa duplikat), dan aktivasi kembali mencatat mutasi MASUK', async () => {
    const mutasiDibuat: Baris[] = [];
    const mutasiDiubah: Baris[] = [];
    const svcAntarKeluar = buatSvc({
      siswa: {
        findFirst: async () => siswaBaris({ status_siswa: 'PINDAH' }),
        update: async (a: Baris) => siswaBaris({ status_siswa: a.data.status_siswa }),
      },
      semester: { findFirst: async () => ({ id: 'sem-aktif' }) },
      mutasiSiswa: {
        findFirst: async () => ({ id: 'm-1', jenis: 'KELUAR' }),
        update: async (a: Baris) => { mutasiDiubah.push(a); return a; },
        create: async (a: Baris) => { mutasiDibuat.push(a.data); return a.data; },
      },
      penempatanSiswa: { findMany: async () => [] },
    });
    await svcAntarKeluar.ubahStatus('s-1', { status_siswa: 'KELUAR', alasan: 'Mengundurkan diri' }, aktor);
    expect(mutasiDibuat).toHaveLength(0);
    expect(mutasiDiubah).toEqual([{ where: { id: 'm-1' }, data: { alasan: 'Mengundurkan diri' } }]);

    const svcMasukKembali = buatSvc({
      siswa: {
        findFirst: async () => siswaBaris({ status_siswa: 'PINDAH' }),
        update: async (a: Baris) => siswaBaris({ status_siswa: a.data.status_siswa }),
      },
      semester: { findFirst: async () => ({ id: 'sem-aktif' }) },
      mutasiSiswa: { create: async (a: Baris) => { mutasiDibuat.push(a.data); return a.data; } },
    });
    await svcMasukKembali.ubahStatus('s-1', { status_siswa: 'AKTIF' }, aktor);
    expect(mutasiDibuat).toHaveLength(1);
    expect(mutasiDibuat[0]).toMatchObject({
      id_siswa: 's-1',
      id_semester: 'sem-aktif',
      jenis: 'MASUK',
      alasan: 'Diaktifkan kembali dari status Pindah',
    });
  });

  it('ubahStatus: siswa tidak ada = 404; status LULUS memetakan penempatan menjadi SELESAI tanpa mencatat mutasi', async () => {
    await expect(buatSvc({ siswa: { findFirst: async () => null } }).ubahStatus('s-x', { status_siswa: 'LULUS' }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    let statusPenempatan: string | undefined;
    let mutasiDipanggil = false;
    const svc = buatSvc({
      siswa: { findFirst: async () => siswaBaris(), update: async (a: Baris) => siswaBaris({ status_siswa: a.data.status_siswa }) },
      mutasiSiswa: { create: async () => { mutasiDipanggil = true; } },
      penempatanSiswa: { findMany: async () => [{ id_rombel: 'r-1' }], updateMany: async (a: Baris) => { statusPenempatan = a.data.status; }, count: async () => 0 },
      rombel: { update: async () => {} },
    });
    await svc.ubahStatus('s-1', { status_siswa: 'LULUS' }, aktor);
    expect(statusPenempatan).toBe('SELESAI');
    expect(mutasiDipanggil).toBe(false);
  });

  it('hapus: menolak konfirmasi tidak cocok (422) dan menolak siswa berriwayat transaksi (409)', async () => {
    let terhapus = false;
    const svcSalah = buatSvc({
      siswa: { findFirst: async () => siswaBaris(), update: async () => { terhapus = true; } },
    });
    await expect(svcSalah.hapus('s-1', { konfirmasi: 'salah-ketik' }, aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(terhapus).toBe(false);

    const svcBerriwayat = buatSvc({
      $queryRaw: async () => [{ riwayat: 'tagihan/keuangan' }],
      siswa: { findFirst: async () => siswaBaris(), update: async () => { terhapus = true; } },
    });
    await expect(svcBerriwayat.hapus('s-1', { konfirmasi: '0012345678' }, aktor)).rejects.toThrow(/tagihan\/keuangan/);
    expect(terhapus).toBe(false);
  });

  it('hapus: soft delete siswa salah input tanpa transaksi dengan konfirmasi NISN/nama, penempatan AKTIF -> KELUAR, akun dicabut', async () => {
    const catatan: Baris = { jumlah: {}, cabut: undefined, status: undefined, deleted: undefined, alasan: undefined };
    const svc = buatSvc({
      $executeRaw: async (_tpl: TemplateStringsArray, ...vals: unknown[]) => { catatan.alasan = vals[0]; return 1; },
      siswa: { findFirst: async () => siswaBaris(), update: async (a: Baris) => { catatan.deleted = a.data.deleted_at; } },
      penempatanSiswa: {
        findMany: async () => [{ id_rombel: 'r-1' }, { id_rombel: 'r-2' }],
        updateMany: async (a: Baris) => { catatan.status = a.data.status; },
        count: async () => 7,
      },
      rombel: { update: async (a: Baris) => { catatan.jumlah[a.where.id] = a.data.jumlah_siswa; } },
    }, { cabut: async (_tx: never, id: string, j: string) => { catatan.cabut = [id, j]; } });
    const r = await svc.hapus('s-1', { konfirmasi: 'budi', alasan: 'Salah input ganda' }, aktor);
    expect(catatan.deleted).toBeInstanceOf(Date);
    expect(catatan.status).toBe('KELUAR');
    expect(catatan.jumlah).toEqual({ 'r-1': 7, 'r-2': 7 });
    expect(catatan.cabut).toEqual(['usr-1', 'SD']);
    expect(catatan.alasan).toBe('Salah input ganda');
    expect(r.message).toBe('Siswa dihapus');
  });
});

describe('OrangTuaService.setUntukSiswa', () => {
  const a = '11111111-1111-4111-8111-111111111111';
  const b = '22222222-2222-4222-8222-222222222222';
  const ORTU = [{ id: a, nama_lengkap: 'Budi', hubungan: 'AYAH' }, { id: b, nama_lengkap: 'Siti', hubungan: 'IBU' }];
  const buat = (o: { ada?: number; siswa?: Baris[]; lama?: Baris[]; ortu?: Baris[] } = {}) => {
    const catatan: Baris = { dilepas: [], dibuat: [], diubah: [], reset: false, hubunganDibuat: [] };
    const svc = new OrangTuaService(tenant({
      $queryRaw: async () => o.siswa ?? [{ id: 's-1' }],
      orangTua: { findMany: async (x: Baris) => (o.ortu ?? ORTU).filter((r) => x.where.id.in.includes(r.id)).slice(0, o.ada ?? 99) },
      siswaOrtu: {
        findMany: async () => o.lama ?? [],
        deleteMany: async (x: Baris) => { catatan.dilepas.push(...x.where.id.in); },
        updateMany: async () => { catatan.reset = true; },
        update: async (x: Baris) => { catatan.diubah.push(x.where.id); },
        create: async (x: Baris) => { catatan.dibuat.push(x.data.id_orang_tua); catatan.hubunganDibuat.push(x.data.hubungan); },
      },
    }) as never);
    return { svc, catatan };
  };

  it('ganda, tanpa wali utama, atau dua wali utama ditolak 422 sebelum menyentuh database', async () => {
    const { svc } = buat();
    await expect(svc.setUntukSiswa('s-1', { orang_tua: [{ id_orang_tua: a, is_wali_utama: true }, { id_orang_tua: a }] }, aktor)).rejects.toThrow(/lebih dari sekali/);
    await expect(svc.setUntukSiswa('s-1', { orang_tua: [{ id_orang_tua: a }, { id_orang_tua: b }] }, aktor)).rejects.toThrow('Harus ada tepat satu wali utama');
    await expect(svc.setUntukSiswa('s-1', { orang_tua: [{ id_orang_tua: a, is_wali_utama: true }, { id_orang_tua: b, is_wali_utama: true }] }, aktor)).rejects.toThrow('tepat satu wali utama');
  });

  it('siswa tidak ada 404; orang tua tidak ada 422', async () => {
    await expect(buat({ siswa: [] }).svc.setUntukSiswa('s-x', { orang_tua: [] }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(buat({ ada: 1 }).svc.setUntukSiswa('s-1', { orang_tua: [{ id_orang_tua: a, is_wali_utama: true }, { id_orang_tua: b }] }, aktor)).rejects.toThrow('1 orang tua tidak ditemukan');
  });

  it('melepas yang tidak ada di daftar, menambah yang baru, memperbarui yang ada', async () => {
    const { svc, catatan } = buat({ lama: [{ id: 'so-a', id_orang_tua: a, hubungan: 'AYAH' }, { id: 'so-x', id_orang_tua: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', hubungan: 'IBU' }] });
    const r = await svc.setUntukSiswa('s-1', { orang_tua: [{ id_orang_tua: a, is_wali_utama: true }, { id_orang_tua: b, hubungan: 'IBU' }] }, aktor);
    expect(catatan.dilepas).toEqual(['so-x']);
    expect(catatan.dibuat).toEqual([b]);
    expect(catatan.diubah).toEqual(['so-a']);
    expect(catatan.reset).toBe(true);
    expect(r.data).toEqual({ id_siswa: 's-1', jumlah: 2, dilepas: 1 });
  });

  it('BUG-034: hubungan disalin dari data orang tua, bukan dari detail siswa', async () => {
    const { svc, catatan } = buat();
    await svc.setUntukSiswa('s-1', { orang_tua: [{ id_orang_tua: a, is_wali_utama: true }, { id_orang_tua: b }] }, aktor);
    expect(catatan.hubunganDibuat).toEqual(['AYAH', 'IBU']);
  });

  it('BUG-034: hubungan yang dikirim berbeda dari data orang tua ditolak 422', async () => {
    await expect(buat().svc.setUntukSiswa('s-1', { orang_tua: [{ id_orang_tua: a, is_wali_utama: true, hubungan: 'WALI' }] }, aktor))
      .rejects.toThrow(/halaman Orang Tua\/Wali/);
  });

  it('BUG-034: dua AYAH atau dua IBU untuk satu siswa ditolak 422', async () => {
    const duaAyah = [{ id: a, nama_lengkap: 'Budi', hubungan: 'AYAH' }, { id: b, nama_lengkap: 'Joko', hubungan: 'AYAH' }];
    await expect(buat({ ortu: duaAyah }).svc.setUntukSiswa('s-1', { orang_tua: [{ id_orang_tua: a, is_wali_utama: true }, { id_orang_tua: b }] }, aktor))
      .rejects.toThrow(/hanya boleh punya satu AYAH/);
    const duaWali = [{ id: a, nama_lengkap: 'Budi', hubungan: 'WALI' }, { id: b, nama_lengkap: 'Joko', hubungan: 'WALI' }];
    await expect(buat({ ortu: duaWali }).svc.setUntukSiswa('s-1', { orang_tua: [{ id_orang_tua: a, is_wali_utama: true }, { id_orang_tua: b }] }, aktor))
      .resolves.toBeDefined();
  });

  it('daftar kosong melepas semua orang tua', async () => {
    const { svc, catatan } = buat({ lama: [{ id: 'so-a', id_orang_tua: a }] });
    const r = await svc.setUntukSiswa('s-1', { orang_tua: [] }, aktor);
    expect(catatan.dilepas).toEqual(['so-a']);
    expect(r.data).toMatchObject({ jumlah: 0, dilepas: 1 });
  });
});

describe('OrangTuaService.ubah (PATCH /orang-tua/:id, USL-025)', () => {
  const ortuBaris = (o: Baris = {}) => ({
    id: 'o-1', id_user: null, nama_lengkap: 'Siti', hubungan: 'IBU', pekerjaan: null, pendidikan_terakhir: null, no_hp: null,
    email: null, alamat: null, penghasilan_bulanan: null, created_at: tgl, updated_at: tgl, ...o,
  });

  it('hanya kolom yang dikirim yang diteruskan; email huruf kecil; respons tanpa NIK', async () => {
    let data: Baris = {};
    const svc = new OrangTuaService(tenant({
      orangTua: {
        findUnique: async () => ({ id: 'o-1' }),
        update: async (a: Baris) => { data = a.data; return ortuBaris({ nama_lengkap: 'Siti Aminah', email: 'siti@contoh.id', penghasilan_bulanan: 3000000 }); },
      },
    }) as never);
    const r = await svc.ubah('o-1', { nama_lengkap: 'Siti Aminah', email: 'Siti@Contoh.ID' }, aktor);
    expect(data).toMatchObject({ nama_lengkap: 'Siti Aminah', email: 'siti@contoh.id', hubungan: undefined, no_hp: undefined });
    expect(r.message).toBe('Orang tua diperbarui');
    expect(r.data).toMatchObject({ id: 'o-1', nama_lengkap: 'Siti Aminah', penghasilan_bulanan: 3000000 });
    expect(r.data).not.toHaveProperty('nik');
    expect(r.data).not.toHaveProperty('nik_enc');
  });

  it('orang tua tidak ada = 404 tanpa update', async () => {
    let diubah = false;
    const svc = new OrangTuaService(tenant({ orangTua: { findUnique: async () => null, update: async () => { diubah = true; } } }) as never);
    await expect(svc.ubah('o-x', { nama_lengkap: 'X' }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    expect(diubah).toBe(false);
  });
});

describe('OrangTuaService.ubah: hubungan (BUG-034)', () => {
  const ortu = { id: 'o-1', id_user: null, nama_lengkap: 'Joko', hubungan: 'WALI', pekerjaan: null, pendidikan_terakhir: null, no_hp: null, email: null, alamat: null, penghasilan_bulanan: null, created_at: tgl, updated_at: tgl };
  const siapkan = (bentrok: Baris[]) => {
    const catat: Baris = { sinkron: null, diubah: false };
    const svc = new OrangTuaService(tenant({
      orangTua: { findUnique: async () => ortu, update: async (x: Baris) => { catat.diubah = true; return { ...ortu, ...x.data }; } },
      siswaOrtu: { findMany: async () => bentrok, updateMany: async (x: Baris) => { catat.sinkron = x; } },
    }) as never);
    return { svc, catat };
  };

  it('anak yang sudah punya AYAH lain: 409 menyebut siswanya, tidak ada yang diubah', async () => {
    const { svc, catat } = siapkan([{ siswa: { nama_lengkap: 'Ani' } }]);
    await expect(svc.ubah('o-1', { hubungan: 'AYAH' }, aktor)).rejects.toThrow(/Ani sudah punya AYAH lain/);
    expect(catat.diubah).toBe(false);
    expect(catat.sinkron).toBeNull();
  });

  it('tanpa bentrok: hubungan diubah dan salinan di siswa_ortu disinkronkan', async () => {
    const { svc, catat } = siapkan([]);
    await svc.ubah('o-1', { hubungan: 'AYAH' }, aktor);
    expect(catat.sinkron).toEqual({ where: { id_orang_tua: 'o-1' }, data: { hubungan: 'AYAH' } });
    expect(catat.diubah).toBe(true);
  });
});

describe('OrangTuaService NIK (F3-10)', () => {
  const lamaEnc = process.env.NIK_ENCRYPTION_KEY;
  const lamaHmac = process.env.NIK_HMAC_KEY;

  afterEach(() => {
    if (lamaEnc === undefined) delete process.env.NIK_ENCRYPTION_KEY;
    else process.env.NIK_ENCRYPTION_KEY = lamaEnc;
    if (lamaHmac === undefined) delete process.env.NIK_HMAC_KEY;
    else process.env.NIK_HMAC_KEY = lamaHmac;
  });

  const baris = (extra: Baris = {}) => ({
    id: 'o-1', id_user: null, nama_lengkap: 'Siti', hubungan: 'IBU', pekerjaan: null, pendidikan_terakhir: null,
    no_hp: null, email: null, alamat: null, penghasilan_bulanan: null, nik_enc: null, nik_hash: null,
    created_at: tgl, updated_at: tgl, siswa_ortu: [], ...extra,
  });

  it('list menandakan ada_nik tanpa membocorkan plaintext maupun ciphertext NIK', async () => {
    const svc = new OrangTuaService(tenant({
      orangTua: {
        findMany: async () => [baris({ id: 'o-ada', nik_enc: Buffer.from('cipher') }), baris({ id: 'o-kosong', nik_enc: null })],
        count: async () => 2,
      },
    }) as never);
    const res = await svc.list({});
    expect(res.data[0].ada_nik).toBe(true);
    expect(res.data[1].ada_nik).toBe(false);
    expect('nik' in res.data[0]).toBe(false);
    expect('nik_enc' in res.data[0]).toBe(false);
    expect('nik_hash' in res.data[0]).toBe(false);
  });

  it('simpanNik melempar 503 bila kunci NIK tidak ada tanpa memanggil database', async () => {
    delete process.env.NIK_ENCRYPTION_KEY;
    delete process.env.NIK_HMAC_KEY;
    let dipanggil = false;
    const svc = new OrangTuaService(tenant({
      $executeRaw: async () => { dipanggil = true; return 1; },
    }) as never);
    await expect(svc.simpanNik('o-1', { nik: '1271010101010001' }, aktor)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(dipanggil).toBe(false);
  });

  it('simpanNik memanggil sp_simpan_nik_ortu dengan kunci & mengembalikan nik_tersamar', async () => {
    process.env.NIK_ENCRYPTION_KEY = 'uji-enkripsi';
    process.env.NIK_HMAC_KEY = 'uji-hmac';
    let sql = '';
    let argumen: unknown[] = [];
    const svc = new OrangTuaService(tenant({
      $executeRaw: async (tpl: TemplateStringsArray, ...vals: unknown[]) => {
        sql = tpl.join('?');
        argumen = vals;
        return 1;
      },
    }) as never);
    const res = await svc.simpanNik('o-1', { nik: '1271010101010001' }, aktor);
    expect(sql).toContain('sp_simpan_nik_ortu');
    expect(argumen).toEqual(['o-1', '1271010101010001', 'uji-enkripsi', 'uji-hmac']);
    expect(res).toMatchObject({
      data: { id: 'o-1', ada_nik: true, nik_tersamar: '1271********0001' },
      message: 'NIK orang tua disimpan',
      meta: null,
    });
  });

  it('bacaNik melempar 503 bila kunci NIK tidak ada; bila ada memanggil fn_baca_nik_ortu', async () => {
    delete process.env.NIK_ENCRYPTION_KEY;
    delete process.env.NIK_HMAC_KEY;
    let dipanggil = false;
    const svc = new OrangTuaService(tenant({
      $queryRaw: async () => { dipanggil = true; return []; },
    }) as never);
    await expect(svc.bacaNik('o-1', aktor)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(dipanggil).toBe(false);

    process.env.NIK_ENCRYPTION_KEY = 'uji-enkripsi';
    process.env.NIK_HMAC_KEY = 'uji-hmac';
    let sql = '';
    let argumen: unknown[] = [];
    const svc2 = new OrangTuaService(tenant({
      $queryRaw: async (tpl: TemplateStringsArray, ...vals: unknown[]) => {
        sql = tpl.join('?');
        argumen = vals;
        return [{ nik: '1271010101010001' }];
      },
    }) as never);
    const res = await svc2.bacaNik('o-1', aktor);
    expect(sql).toContain('fn_baca_nik_ortu');
    expect(argumen).toEqual(['o-1', 'uji-enkripsi']);
    expect(res).toMatchObject({ data: { id: 'o-1', nik: '1271010101010001' }, message: 'OK', meta: null });
  });
});
