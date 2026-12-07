import { BadRequestException, ForbiddenException, NotFoundException, StreamableFile, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { Readable } from 'node:stream';
import { AbsensiService, hariIniWib } from './absensi.service';

// Uji koreksi rekap (hitungUlangRekap) dan bukti sakit/izin (unggahBukti, bukaBukti). Tabel dan StorageService ditiru.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const user = (role: Role, sub = 'u-wali') => ({ sub, jenjang: ['SD'] as Jenjang[], roles: [{ role, jenjang: 'SD' as Jenjang }] });
const aktor = (sub = 'u-wali') => ({ id: sub, roles: ['WALI_KELAS'] });

const hariIni = hariIniWib();
const geser = (hari: number) => new Date(Date.parse(`${hariIni}T00:00:00Z`) + hari * 86_400_000);
const semesterAktif = { nama: 'Ganjil', is_active: true, tgl_mulai: geser(-60), tgl_selesai: geser(60) };
const rombel = { id: 'r-1', nama_rombel: '7A', id_semester: 'sem', wali_kelas: { id_user: 'u-wali' } };

/** StorageService palsu: `upload` menjalankan callback sebelumSimpan seperti aslinya, lalu mengembalikan id objek. */
function penyimpanan(catat: string[] = []) {
  return {
    upload: async (_req: unknown, jenjang: string, modul: string, opsi?: { sebelumSimpan?: (b: Record<string, string>) => Promise<void> }) => {
      await opsi?.sebelumSimpan?.({});
      catat.push(`upload:${jenjang}:${modul}`);
      return { id: 'obj-1' };
    },
    attachStorage: async (_tx: unknown, id: string, modul: string, idRecord: string) => {
      catat.push(`attach:${id}:${modul}:${idRecord}`);
    },
    buka: async () => ({ stream: Readable.from(['isi']), mime: 'application/pdf', nama: 'surat sakit.pdf', ukuran: 4 }),
  };
}

function tenant(tabel: Baris, sql: string[] = []) {
  const tx = {
    $executeRaw: async (s: string[]) => { sql.push(s.join('?')); return 1; },
    $queryRaw: async (s: string[]) => { sql.push(s.join('?')); return [{ n: 3 }]; },
    rombel: { findUnique: async () => rombel },
    semester: { findUnique: async () => semesterAktif },
    ...tabel,
  };
  return { jenjang: 'SD' as Jenjang, db: tx, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
}

describe('AbsensiService.hitungUlangRekap', () => {
  const aktorAj = aktor('u-admin');

  it('semua semester aktif dihitung; bulan dan tahun kosong = bulan ini WIB', async () => {
    const sql: string[] = [];
    const svc = new AbsensiService(tenant({ semester: { findMany: async () => [{ id: 'sem-a' }, { id: 'sem-b' }] } }, sql) as never, penyimpanan() as never);
    const r = await svc.hitungUlangRekap({}, aktorAj);
    expect(sql).toHaveLength(2);
    expect(sql.every((q) => q.includes('sp_hitung_rekap_absensi'))).toBe(true);
    expect(r.data).toEqual({ bulan: Number(hariIni.slice(5, 7)), tahun: Number(hariIni.slice(0, 4)), baris: 6 });
  });

  it('bulan tanpa tahun (atau sebaliknya) = 400; tidak ada semester aktif = 422', async () => {
    const svc = new AbsensiService(tenant({ semester: { findMany: async () => [] } }) as never, penyimpanan() as never);
    await expect(svc.hitungUlangRekap({ bulan: 8 }, aktorAj)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.hitungUlangRekap({ tahun: 2026 }, aktorAj)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.hitungUlangRekap({ bulan: 8, tahun: 2026 }, aktorAj)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe('AbsensiService.unggahBukti', () => {
  let dipakai: string[] = [];
  beforeEach(() => { dipakai = []; });
  const catatan = (status: string) => ({
    absensiHarian: {
      findUnique: async () => ({ id_rombel: 'r-1', status_kehadiran: status, tanggal: new Date(`${hariIni}T00:00:00Z`) }),
      update: async (a: Baris) => { dipakai.push(`update:${a.data.id_storage_object_bukti}`); return {}; },
    },
  });

  it('wali kelas, catatan SAKIT: unggah ke modul absensi, tautkan objek, lalu tulis id bukti di transaksi', async () => {
    const catat: string[] = [];
    const svc = new AbsensiService(tenant(catatan('SAKIT')) as never, penyimpanan(catat) as never);
    const r = await svc.unggahBukti({} as never, 'a-1', user('WALI_KELAS'), aktor());
    expect(catat).toEqual(['upload:SD:absensi', 'attach:obj-1:absensi:a-1']);
    expect(dipakai).toEqual(['update:obj-1']);
    expect(r.data).toEqual({ id: 'a-1', ada_bukti: true });
  });

  it('IZIN boleh; HADIR dan ALPHA = 422 dan berkas TIDAK diunggah', async () => {
    const izin = new AbsensiService(tenant(catatan('IZIN')) as never, penyimpanan() as never);
    await expect(izin.unggahBukti({} as never, 'a-1', user('WALI_KELAS'), aktor())).resolves.toBeDefined();
    for (const status of ['HADIR', 'ALPHA']) {
      const catat: string[] = [];
      const svc = new AbsensiService(tenant(catatan(status)) as never, penyimpanan(catat) as never);
      await expect(svc.unggahBukti({} as never, 'a-1', user('WALI_KELAS'), aktor())).rejects.toThrow(/hanya untuk catatan SAKIT atau IZIN/);
      expect(catat).toEqual([]);
    }
  });

  it('bukan wali kelas = 403 (KS hanya membaca); catatan tidak ada = 404; semester tidak aktif = 422', async () => {
    const lain = new AbsensiService(tenant(catatan('SAKIT')) as never, penyimpanan() as never);
    await expect(lain.unggahBukti({} as never, 'a-1', user('WALI_KELAS', 'u-lain'), aktor('u-lain'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(lain.unggahBukti({} as never, 'a-1', user('KEPALA_SEKOLAH', 'u-ks'), aktor('u-ks'))).rejects.toBeInstanceOf(ForbiddenException);
    const kosong = new AbsensiService(tenant({ absensiHarian: { findUnique: async () => null } }) as never, penyimpanan() as never);
    await expect(kosong.unggahBukti({} as never, 'a-x', user('WALI_KELAS'), aktor())).rejects.toBeInstanceOf(NotFoundException);
    const lama = new AbsensiService(tenant({ ...catatan('SAKIT'), semester: { findUnique: async () => ({ ...semesterAktif, is_active: false }) } }) as never, penyimpanan() as never);
    await expect(lama.unggahBukti({} as never, 'a-1', user('WALI_KELAS'), aktor())).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe('AbsensiService.bukaBukti', () => {
  const rec = (idObjek: string | null) => ({ absensiHarian: { findUnique: async () => ({ id_siswa: 's-1', id_rombel: 'r-1', id_storage_object_bukti: idObjek }) } });

  it('tanpa bukti = 404', async () => {
    const svc = new AbsensiService(tenant(rec(null)) as never, penyimpanan() as never);
    await expect(svc.bukaBukti('a-1', user('ADMIN_JENJANG', 'u-admin'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('staf dan wali kelas rombel itu: berkas dialirkan apa adanya (StreamableFile) dengan nama aman di header', async () => {
    const svc = new AbsensiService(tenant(rec('obj-1')) as never, penyimpanan() as never);
    for (const u of [user('ADMIN_JENJANG', 'u-admin'), user('KEPALA_SEKOLAH', 'u-ks'), user('WALI_KELAS')]) {
      const f = await svc.bukaBukti('a-1', u);
      expect(f).toBeInstanceOf(StreamableFile);
      expect(f.getHeaders()).toMatchObject({ type: 'application/pdf', disposition: "inline; filename*=UTF-8''surat%20sakit.pdf", length: 4 });
    }
    await expect(svc.bukaBukti('a-1', user('WALI_KELAS', 'u-lain'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('siswa hanya miliknya sendiri; orang tua hanya anaknya', async () => {
    const sendiri = new AbsensiService(tenant({ ...rec('obj-1'), siswa: { findFirst: async () => ({ id: 's-1' }) } }) as never, penyimpanan() as never);
    await expect(sendiri.bukaBukti('a-1', user('SISWA', 'u-s'))).resolves.toBeInstanceOf(StreamableFile);
    const lain = new AbsensiService(tenant({ ...rec('obj-1'), siswa: { findFirst: async () => ({ id: 's-9' }) } }) as never, penyimpanan() as never);
    await expect(lain.bukaBukti('a-1', user('SISWA', 'u-s'))).rejects.toBeInstanceOf(ForbiddenException);
    const anak = new AbsensiService(tenant({ ...rec('obj-1'), siswaOrtu: { findFirst: async () => ({ id: 'so-1' }) } }) as never, penyimpanan() as never);
    await expect(anak.bukaBukti('a-1', user('ORANG_TUA', 'u-o'))).resolves.toBeInstanceOf(StreamableFile);
    const bukanAnak = new AbsensiService(tenant({ ...rec('obj-1'), siswaOrtu: { findFirst: async () => null } }) as never, penyimpanan() as never);
    await expect(bukanAnak.bukaBukti('a-1', user('ORANG_TUA', 'u-o'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('AUD-04 multi-role WALI_KELAS+ORANG_TUA melihat bukti anak di rombel lain', async () => {
    const multi = {
      sub: 'u-lain',
      jenjang: ['SD'] as Jenjang[],
      roles: [{ role: 'WALI_KELAS' as Role, jenjang: 'SD' as Jenjang }, { role: 'ORANG_TUA' as Role, jenjang: 'SD' as Jenjang }],
    };
    const boleh = new AbsensiService(tenant({ ...rec('obj-1'), siswaOrtu: { findFirst: async () => ({ id: 'so-1' }) } }) as never, penyimpanan() as never);
    await expect(boleh.bukaBukti('a-1', multi)).resolves.toBeInstanceOf(StreamableFile);
    const tolak = new AbsensiService(tenant({ ...rec('obj-1'), siswaOrtu: { findFirst: async () => null } }) as never, penyimpanan() as never);
    await expect(tolak.bukaBukti('a-1', multi)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
