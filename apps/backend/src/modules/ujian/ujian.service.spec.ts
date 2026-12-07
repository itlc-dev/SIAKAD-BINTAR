import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { UjianService } from './ujian.service';

const user = (role: Role, sub = 'u-1') => ({ sub, jenjang: ['SD'] as Jenjang[], roles: [{ role, jenjang: 'SD' as Jenjang }] });
const aktor = { id: 'u-1', roles: ['SISWA'] };
const periode = (status_penempatan = 'DIUMUMKAN') => ({
  id: 'pu-1', jenis_ujian: 'PTS', tgl_mulai: new Date('2026-11-09'), tgl_selesai: new Date('2026-11-20'), status_penempatan,
  semester: { tahun_ajaran: { kode: '2026/2027' } },
});

function tenant(opsi: { desain: string; penempatan?: string; tunggakan?: number; kali?: number; maksHari?: unknown }) {
  const sql: string[] = [];
  const tx = {
    periodeUjian: { findFirst: async () => periode(opsi.penempatan) },
    siswa: { findUnique: async () => ({ id: 's-1', nama_lengkap: 'Siswa Demo', nis: '1', nisn: '2' }) },
    $queryRaw: async (s: TemplateStringsArray) => {
      const q = s.join('?');
      sql.push(q);
      if (q.includes('fn_evaluasi_kartu')) return [{ status_akses: opsi.desain === 'NONE' ? 'BLOCKED' : 'REGULAR_UNLOCKED', jenis_desain_kartu: opsi.desain, batas_waktu_sementara: null, kali_pengajuan_override: opsi.kali ?? 0 }];
      if (q.includes('fn_tunggakan_spp')) return [{ tunggakan: opsi.tunggakan ?? 0 }];
      if (q.includes('peserta_ujian')) return [{ no_peserta: 'SD-2026-1-PTS-0001', no_kursi: 3, kode_ruangan: 'R01', nama_ruangan: 'Ruang 1', lantai: '1' }];
      if (q.includes('penempatan_siswa')) return [{ nama_rombel: '1-A', tingkat: '1', program_keahlian: null }];
      if (q.includes('jadwal_ujian')) {
        return [{ tanggal: new Date('2026-11-09'), no_sesi: 1, jam_mulai: new Date('1970-01-01T07:30:00Z'), jam_selesai: new Date('1970-01-01T09:30:00Z'), mata_pelajaran: 'Matematika' }];
      }
      return [];
    },
  };
  const db = { siswa: { findFirst: async () => ({ id: 's-1' }) }, siswaOrtu: { findFirst: async () => null } };
  // schema_yayasan: konfigurasi `maks_hari_dispensasi` jenjang (kasir perlu tahu batasnya, GAP-04).
  const yayasan = { unitJenjang: { findUnique: async () => ({ atribut_spesifik: opsi.maksHari === undefined ? {} : { maks_hari_dispensasi: opsi.maksHari } }) } };
  return { t: { jenjang: 'SD' as Jenjang, db, yayasan, transaksi: async (_a: unknown, fn: (x: typeof tx) => Promise<unknown>) => fn(tx) }, sql };
}

describe('UjianService.cetak', () => {
  it('desain NONE = 403 dengan nominal tunggakan, diperiksa sebelum penempatan (409)', async () => {
    const { t } = tenant({ desain: 'NONE', penempatan: 'DRAFT', tunggakan: 150000 });
    const e = await new UjianService(t as never).cetak({}, user('SISWA'), aktor).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ForbiddenException);
    expect((e as Error).message).toContain('Rp 150.000');
  });

  it('kartu reguler + penempatan belum diumumkan = 409', async () => {
    const { t } = tenant({ desain: 'KARTU_REGULER', penempatan: 'DRAFT' });
    await expect(new UjianService(t as never).cetak({}, user('SISWA'), aktor)).rejects.toBeInstanceOf(ConflictException);
  });

  it('kartu reguler + diumumkan: nomor peserta, ruang, kursi, dan jadwal kelompok siswa', async () => {
    const { t, sql } = tenant({ desain: 'KARTU_REGULER' });
    const r = await new UjianService(t as never).cetak({}, user('SISWA'), aktor);
    expect(r.data).toMatchObject({
      kartu: { jenis_desain_kartu: 'KARTU_REGULER' },
      periode: { tgl_mulai: '2026-11-09' },
      siswa: { nama_rombel: '1-A' },
      peserta: { no_peserta: 'SD-2026-1-PTS-0001', ruang: { kode_ruangan: 'R01' }, no_kursi: 3 },
      jadwal: [{ tanggal: '2026-11-09', no_sesi: 1, jam_mulai: '07:30', mata_pelajaran: 'Matematika' }],
    });
    expect(sql[0]).toContain('fn_evaluasi_kartu'); // status selalu dievaluasi ulang, tidak dibaca dari baris tersimpan
  });

  it('siswa lain (id_siswa bukan dirinya) = 403; staf TU tanpa id_siswa = 400', async () => {
    const { t } = tenant({ desain: 'KARTU_REGULER' });
    await expect(new UjianService(t as never).cetak({ id_siswa: 's-lain' }, user('SISWA'), aktor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(new UjianService(t as never).cetak({}, user('STAF_TU'), aktor)).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('UjianService.status', () => {
  it('mengembalikan hasil fn_evaluasi_kartu beserta tunggakan', async () => {
    const { t } = tenant({ desain: 'NONE', tunggakan: 300000 });
    const r = await new UjianService(t as never).status({}, user('SISWA'), aktor);
    expect(r.data).toMatchObject({ status_akses: 'BLOCKED', jenis_desain_kartu: 'NONE', tunggakan: 300000, periode: { id: 'pu-1' } });
  });

  it('memuat jumlah dispensasi dan batas maks_hari_dispensasi untuk layar KSR-03 (null bila belum dikonfigurasi)', async () => {
    const ada = await new UjianService(tenant({ desain: 'NONE', kali: 2, maksHari: 7 }).t as never).status({}, user('SISWA'), aktor);
    expect(ada.data).toMatchObject({ kali_pengajuan_override: 2, maks_hari_dispensasi: 7 });
    const belum = await new UjianService(tenant({ desain: 'NONE' }).t as never).status({}, user('SISWA'), aktor);
    expect(belum.data).toMatchObject({ kali_pengajuan_override: 0, maks_hari_dispensasi: null });
    const rusak = await new UjianService(tenant({ desain: 'NONE', maksHari: 'abc' }).t as never).status({}, user('SISWA'), aktor);
    expect(rusak.data).toMatchObject({ maks_hari_dispensasi: null });
  });
});

describe('UjianService.cetakMassal (PRM-05)', () => {
  it('penempatan belum DIUMUMKAN = 409', async () => {
    const { t } = tenant({ desain: 'KARTU_REGULER', penempatan: 'DRAFT' });
    await expect(new UjianService(t as never).cetakMassal({ id_siswa: ['s-1'] }, aktor)).rejects.toBeInstanceOf(ConflictException);
  });

  it('memisahkan siswa yang bisa dicetak dan melaporkan siswa terblokir/tanpa peserta per siswa, sekaligus deduplikasi', async () => {
    const map: Record<string, { id: string; nama_lengkap: string; nis: string; nisn: string }> = {
      's-ok': { id: 's-ok', nama_lengkap: 'Ani', nis: '101', nisn: '001' },
      's-tunggak': { id: 's-tunggak', nama_lengkap: 'Budi', nis: '102', nisn: '002' },
      's-tanpa-no': { id: 's-tanpa-no', nama_lengkap: 'Citra', nis: '103', nisn: '003' },
    };
    const tx = {
      periodeUjian: { findFirst: async () => periode('DIUMUMKAN') },
      siswa: {
        findMany: async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((id) => map[id]).filter(Boolean),
      },
      $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
        const q = s.join('?');
        if (q.includes('fn_evaluasi_kartu')) {
          const ids = (v[0] as string[]) ?? [];
          return ids.map((id) =>
            id === 's-tunggak'
              ? { id_siswa: id, status_akses: 'BLOCKED', jenis_desain_kartu: 'NONE', batas_waktu_sementara: null, kali_pengajuan_override: 0 }
              : { id_siswa: id, status_akses: 'REGULAR_UNLOCKED', jenis_desain_kartu: 'KARTU_REGULER', batas_waktu_sementara: null, kali_pengajuan_override: 0 },
          );
        }
        if (q.includes('fn_tunggakan_spp')) {
          const ids = (v[1] as string[]) ?? [];
          return ids.map((id) => ({ id_siswa: id, tunggakan: 200000 }));
        }
        if (q.includes('peserta_ujian')) {
          const ids = (v[1] as string[]) ?? [];
          return ids.includes('s-ok')
            ? [{ id_siswa: 's-ok', no_peserta: 'SD-2026-1-PTS-0001', no_kursi: 1, kode_ruangan: 'R01', nama_ruangan: 'Ruang 1', lantai: '1' }]
            : [];
        }
        if (q.includes('penempatan_siswa')) {
          return [{ id_siswa: 's-ok', nama_rombel: '1-A', tingkat: '1', program_keahlian: null }];
        }
        if (q.includes('jadwal_ujian')) return [];
        return [];
      },
    };
    const t = { jenjang: 'SD' as Jenjang, transaksi: async (_a: unknown, fn: (x: typeof tx) => Promise<unknown>) => fn(tx) };
    const r = await new UjianService(t as never).cetakMassal({ id_siswa: ['s-ok', 's-ok', 's-tunggak', 's-tanpa-no', 's-hilang'] }, aktor);
    expect(r.data.berhasil).toHaveLength(1);
    expect(r.data.berhasil[0].siswa.id).toBe('s-ok');
    expect(r.data.gagal).toEqual([
      expect.objectContaining({ id_siswa: 's-tunggak', nama_lengkap: 'Budi', status: 403, alasan: expect.stringContaining('Rp 200.000') }),
      expect.objectContaining({ id_siswa: 's-tanpa-no', nama_lengkap: 'Citra', status: 409 }),
      expect.objectContaining({ id_siswa: 's-hilang', status: 404 }),
    ]);
  });
});
