import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { bulanDalamSemester, TagihanMassalService, tanggalSah } from './tagihan-massal.service';

// Tabel palsu: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-bnd', roles: ['BENDAHARA'] };
const tgl = new Date('2026-11-19T00:00:00.000Z');
const ID_JENIS = '11111111-1111-4111-8111-111111111111';
const ID_SEM = '22222222-2222-4222-8222-222222222222';

const jenisSpp = (o: Baris = {}) => ({
  id: ID_JENIS, kode: 'SPP', nama: 'SPP Bulanan', kategori: 'SPP', nominal_default: '200000.00', is_recurring: true, frekuensi: 'BULANAN',
  is_active: true, created_at: tgl, updated_at: tgl, ...o,
});

function siapkan(o: { jenis?: Baris | null; periode?: Baris | null; kodeAda?: boolean; hitung?: Baris } = {}) {
  const sql: string[] = [];
  const dibuat: Baris[] = [];
  const diubah: Baris[] = [];
  const periodeDicari: Baris[] = [];
  const db: Baris = {
    jenisTagihan: {
      findUnique: async () => (o.jenis === undefined ? jenisSpp() : o.jenis),
      findFirst: async () => (o.kodeAda ? { id: 'lain' } : null),
      create: async (x: Baris) => { dibuat.push(x.data); return { id: 'baru', created_at: tgl, updated_at: tgl, ...x.data }; },
      update: async (x: Baris) => { diubah.push(x.data); return { ...jenisSpp(), ...Object.fromEntries(Object.entries(x.data).filter(([, v]) => v !== undefined)) }; },
    },
    semester: { findUnique: async () => ({ tgl_mulai: new Date('2026-07-13T00:00:00Z'), tgl_selesai: new Date('2026-12-19T00:00:00Z') }) },
    periodeUjian: {
      findFirst: async (x: Baris) => {
        periodeDicari.push(x.where);
        return o.periode === undefined ? null : o.periode;
      },
    },
    $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
      const t = s.join('?').replace(/\s+/g, ' ');
      sql.push(`${t}|${v.join(',')}`);
      if (t.includes('sp_generate_tagihan')) return [{ dibuat: 270, dilewati: 10 }];
      return [o.hitung ?? { sasaran: 280, sudah_ada: 10 }];
    },
  };
  const tenant = { db, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(db) };
  return { svc: new TagihanMassalService(tenant as never), sql, dibuat, diubah, periodeDicari };
}

const dto = (o: Baris = {}) => ({ id_jenis_tagihan: ID_JENIS, id_semester: ID_SEM, bulan: '2026-12', tgl_jatuh_tempo: '2026-12-10', ...o });

describe('tanggalSah dan bulanDalamSemester', () => {
  it('tanggal kalender yang sah saja', () => {
    expect(tanggalSah('2026-02-28')).toBeInstanceOf(Date);
    expect(tanggalSah('2026-02-30')).toBeNull();
  });
  it('bulan beririsan dengan rentang semester', () => {
    const mulai = new Date('2026-07-13T00:00:00Z');
    const selesai = new Date('2026-12-19T00:00:00Z');
    expect(bulanDalamSemester('2026-07', mulai, selesai)).toBe(true);
    expect(bulanDalamSemester('2026-12', mulai, selesai)).toBe(true);
    expect(bulanDalamSemester('2026-06', mulai, selesai)).toBe(false);
    expect(bulanDalamSemester('2027-01', mulai, selesai)).toBe(false);
  });
});

describe('TagihanMassalService: jenis tagihan (KSR-04)', () => {
  it('kode yang sudah dipakai: 409', async () => {
    const { svc } = siapkan({ kodeAda: true });
    await expect(svc.buatJenis({ kode: 'SPP', nama: 'x', kategori: 'SPP', nominal_default: 1, is_recurring: false }, aktor)).rejects.toBeInstanceOf(ConflictException);
  });
  it('berulang tanpa frekuensi: 422; tidak berulang: frekuensi dikosongkan', async () => {
    const { svc, dibuat } = siapkan();
    await expect(svc.buatJenis({ kode: 'KGT', nama: 'Kegiatan', kategori: 'KEGIATAN', nominal_default: 50000, is_recurring: true }, aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    await svc.buatJenis({ kode: 'SRG', nama: 'Seragam', kategori: 'LAINNYA', nominal_default: 300000, is_recurring: false, frekuensi: 'BULANAN' }, aktor);
    expect(dibuat[0]).toMatchObject({ kode: 'SRG', frekuensi: null, is_active: true });
  });
  it('ubah: tidak ada 404; berhenti berulang mengosongkan frekuensi', async () => {
    await expect(siapkan({ jenis: null }).svc.ubahJenis(ID_JENIS, { nama: 'x' }, aktor)).rejects.toBeInstanceOf(NotFoundException);
    const { svc, diubah } = siapkan();
    const r = await svc.ubahJenis(ID_JENIS, { is_recurring: false }, aktor);
    expect(diubah[0]).toMatchObject({ is_recurring: false, frekuensi: null });
    expect(r.data).toMatchObject({ nominal_default: 200000 });
  });
});

describe('TagihanMassalService: generate (KSR-05)', () => {
  it('memanggil sp_generate_tagihan lewat transaksi aktor dan mengembalikan {dibuat, dilewati}', async () => {
    const { svc, sql } = siapkan();
    const r = await svc.generate(dto(), aktor);
    expect(r.data).toEqual({ dibuat: 270, dilewati: 10, periode_ujian_terdampak: null });
    expect(sql[0]).toContain('sp_generate_tagihan');
    expect(sql[0]).toContain(`${ID_JENIS},${ID_SEM},2026-12,2026-12-10,`);
  });

  it('jenis BULANAN tanpa bulan, jenis non-bulanan dengan bulan, dan bulan di luar semester: 422 per field', async () => {
    const galatField = async (p: Promise<unknown>) => {
      const e = await p.then(() => null, (x: unknown) => x);
      return (e as UnprocessableEntityException).getResponse() as { message: { field: string }[] };
    };
    expect((await galatField(siapkan().svc.generate(dto({ bulan: null }), aktor))).message[0]!.field).toBe('bulan');
    const sekali = siapkan({ jenis: jenisSpp({ is_recurring: false, frekuensi: null, kategori: 'LAINNYA' }) });
    expect((await galatField(sekali.svc.generate(dto(), aktor))).message[0]!.field).toBe('bulan');
    expect((await galatField(siapkan().svc.generate(dto({ bulan: '2027-02' }), aktor))).message[0]!.field).toBe('bulan');
    expect((await galatField(siapkan().svc.generate(dto({ tgl_jatuh_tempo: '2026-02-30' }), aktor))).message[0]!.field).toBe('tgl_jatuh_tempo');
  });

  it('jenis nonaktif 422, jenis tidak ada 404, dan tidak ada yang ditulis', async () => {
    const nonaktif = siapkan({ jenis: jenisSpp({ is_active: false }) });
    await expect(nonaktif.svc.generate(dto(), aktor)).rejects.toThrow(/dinonaktifkan/);
    expect(nonaktif.sql).toHaveLength(0);
    await expect(siapkan({ jenis: null }).svc.generate(dto(), aktor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('SPP: periode ujian aktif yang mulai pada/setelah jatuh tempo dilaporkan; kategori lain tidak dicari', async () => {
    const periode = { jenis_ujian: 'PAS', tgl_mulai: new Date('2026-12-14T00:00:00Z'), tgl_selesai: new Date('2026-12-19T00:00:00Z') };
    const spp = siapkan({ periode });
    const r = await spp.svc.generate(dto(), aktor);
    expect(r.data.periode_ujian_terdampak).toEqual({ jenis_ujian: 'PAS', tgl_mulai: '2026-12-14', tgl_selesai: '2026-12-19' });
    expect(spp.periodeDicari[0]).toMatchObject({ id_semester: ID_SEM, is_active: true });
    const lain = siapkan({ jenis: jenisSpp({ kategori: 'KEGIATAN' }), periode });
    expect((await lain.svc.generate(dto(), aktor)).data.periode_ujian_terdampak).toBeNull();
    expect(lain.periodeDicari).toHaveLength(0);
  });

  it('pratinjau: sasaran, sudah ada, akan dibuat, tanpa memanggil fungsi tulis', async () => {
    const { svc, sql } = siapkan({ hitung: { sasaran: 280, sudah_ada: 280 } });
    const r = await svc.pratinjau(dto());
    expect(r.data).toMatchObject({ jenis_tagihan: 'SPP Bulanan', nominal: 200000, sasaran: 280, sudah_ada: 280, akan_dibuat: 0 });
    expect(sql.some((q) => q.includes('sp_generate_tagihan'))).toBe(false);
  });
});
