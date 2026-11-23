import { ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { hitungBatasDispensasi } from './dispensasi';
import { DispensasiService } from './dispensasi.service';

// Semua waktu di bawah ditulis UTC; WIB = UTC + 7. 2026-11-18 10.00 WIB = 03.00 UTC.
const SEKARANG = new Date('2026-11-18T03:00:00.000Z');
const SELESAI_JAUH = new Date('2026-12-31T00:00:00.000Z'); // kolom DATE: tengah malam UTC

describe('hitungBatasDispensasi (keputusan tim: pilihan 1-7 hari)', () => {
  it('1 hari = sampai akhir hari ini WIB (00.00 WIB besok); 7 hari = enam hari lagi', () => {
    expect(hitungBatasDispensasi(1, SEKARANG, SELESAI_JAUH)?.berlakuSampai.toISOString()).toBe('2026-11-18T17:00:00.000Z'); // 19 Nov 00.00 WIB
    expect(hitungBatasDispensasi(7, SEKARANG, SELESAI_JAUH)?.berlakuSampai.toISOString()).toBe('2026-11-24T17:00:00.000Z'); // 25 Nov 00.00 WIB
  });

  it('tidak pernah melewati now + 7 hari, di jam berapa pun (batas yang diperiksa sp_override_kartu)', () => {
    for (let jam = 0; jam < 24; jam++) {
      const t = new Date(Date.UTC(2026, 10, 18, jam, 59, 59));
      const b = hitungBatasDispensasi(7, t, SELESAI_JAUH)!;
      expect(b.berlakuSampai.getTime()).toBeLessThanOrEqual(t.getTime() + 7 * 24 * 3600 * 1000);
      expect(b.berlakuSampai.getTime()).toBeGreaterThan(t.getTime());
    }
  });

  it('pukul 23.59 WIB, 1 hari = hanya satu menit lagi (akhir hari yang sama)', () => {
    const t = new Date('2026-11-18T16:59:00.000Z'); // 23.59 WIB
    expect(hitungBatasDispensasi(1, t, SELESAI_JAUH)?.berlakuSampai.toISOString()).toBe('2026-11-18T17:00:00.000Z');
  });

  it('dipotong akhir hari terakhir periode ujian (00.00 WIB sehari setelah tgl_selesai)', () => {
    const b = hitungBatasDispensasi(7, SEKARANG, new Date('2026-11-20T00:00:00.000Z'))!;
    expect(b.dipotongPeriode).toBe(true);
    expect(b.berlakuSampai.toISOString()).toBe('2026-11-20T17:00:00.000Z'); // 21 Nov 00.00 WIB
    expect(hitungBatasDispensasi(1, SEKARANG, new Date('2026-11-20T00:00:00.000Z'))?.dipotongPeriode).toBe(false);
  });

  it('periode sudah berakhir: null', () => {
    expect(hitungBatasDispensasi(3, SEKARANG, new Date('2026-11-17T00:00:00.000Z'))).toBeNull();
  });
});

// ─── DispensasiService (tabel dan fungsi SQL palsu) ───────────────────────────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const user = { sub: 'u-ksr', jenjang: ['SMP'], roles: [{ role: 'KASIR', jenjang: 'SMP' }] };
const ID_SISWA = '11111111-1111-4111-8111-111111111111';
const dto = (o: Baris = {}) => ({ id_siswa: ID_SISWA, hari: 3 as const, alasan_dispensasi: 'Menunggu gaji orang tua', ...o });

function siapkan(o: { staf?: Baris | null; shift?: Baris | null; periode?: Baris | null; siswa?: Baris | null; spGagal?: Error } = {}) {
  const sql: string[] = [];
  const stafWhere: unknown[] = [];
  const db: Baris = {
    staf: { findFirst: async (a: Baris) => { stafWhere.push(a.where); return o.staf === undefined ? { id: 'staf-1' } : o.staf; } },
    shiftKasir: { findFirst: async () => (o.shift === undefined ? { id: 'shift-1' } : o.shift) },
    periodeUjian: { findFirst: async () => (o.periode === undefined ? { id: 'per-1', tgl_selesai: new Date('2099-12-31T00:00:00.000Z') } : o.periode) },
    siswa: { findFirst: async () => (o.siswa === undefined ? { id: ID_SISWA } : o.siswa) },
    $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
      const t = s.join('?').replace(/\s+/g, ' ');
      sql.push(`${t}|${v.join(',')}`);
      if (t.includes('sp_override_kartu')) { if (o.spGagal) throw o.spGagal; return [{ id: 'h-1' }]; }
      return [{ status_akses: 'TEMPORARY_OVERRIDE', kali_pengajuan_override: 2, tunggakan: '200000' }];
    },
  };
  const tenant = { db, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(db) };
  return { svc: new DispensasiService(tenant as never, {} as never, {} as never), sql, stafWhere };
}

describe('DispensasiService.beri', () => {
  it('memanggil sp_override_kartu dengan shift dan petugas pemanggil; perpanjangan (ke-2) diberi tahu', async () => {
    const { svc, sql } = siapkan();
    const r = await svc.beri(dto(), user as never, { id: 'u-ksr', roles: ['KASIR'] });
    expect(sql[0]).toContain('sp_override_kartu');
    expect(sql[0]).toContain(`${ID_SISWA},per-1,shift-1,staf-1,Menunggu gaji orang tua,`);
    expect(r.data).toMatchObject({ status_akses: 'TEMPORARY_OVERRIDE', kali_pengajuan_override: 2, tunggakan: 200000, dipotong_periode: false });
    expect(r.message).toBe('Dispensasi diperpanjang (dispensasi ke-2)');
  });

  it('tanpa shift BUKA 409; bukan staf 403; periode atau siswa tidak ada 404; periode berakhir 422', async () => {
    const aktor = { id: 'u-ksr', roles: ['KASIR'] };
    await expect(siapkan({ shift: null }).svc.beri(dto(), user as never, aktor)).rejects.toBeInstanceOf(ConflictException);
    await expect(siapkan({ staf: null }).svc.beri(dto(), user as never, aktor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(siapkan({ periode: null }).svc.beri(dto(), user as never, aktor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(siapkan({ siswa: null }).svc.beri(dto(), user as never, aktor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(siapkan({ periode: { id: 'p', tgl_selesai: new Date('2020-01-01T00:00:00.000Z') } }).svc.beri(dto(), user as never, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('hanya staf aktif yang boleh memberi dispensasi: staf nonaktif ditolak 403 (BUG-101)', async () => {
    const t = siapkan({ staf: null });
    await expect(t.svc.beri(dto(), user as never, { id: 'u-ksr', roles: ['KASIR'] })).rejects.toThrow(/staf kasir yang aktif/);
    expect(t.stafWhere[0]).toEqual({ id_user: 'u-ksr', deleted_at: null, is_active: true });
  });

  it('penolakan dari fungsi SQL (mis. BT409 siswa sudah lunas) diteruskan apa adanya', async () => {
    const galat = Object.assign(new Error('Siswa tidak menunggak'), { code: 'P2010' });
    await expect(siapkan({ spGagal: galat }).svc.beri(dto(), user as never, { id: 'u-ksr', roles: ['KASIR'] })).rejects.toBe(galat);
  });
});
