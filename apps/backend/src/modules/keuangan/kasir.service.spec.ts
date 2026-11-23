import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Jenjang, Role } from '@siakad/shared-types';
import { uraiTokenKwitansi } from '../../common/ttd.util';
import type { BayarDto } from './keuangan.dto';
import { galatBisnis, hashBadan, KasirService } from './kasir.service';

const user = (role: Role, sub = 'u-kasir') => ({ sub, jenjang: ['SD'] as Jenjang[], roles: [{ role, jenjang: 'SD' as Jenjang }] });
const aktor = { id: 'u-kasir', roles: ['KASIR'] };
const KUNCI = 'kunci-uji-0123456789';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const dto = (items = [{ id_tagihan: B, nominal: 2000 }, { id_tagihan: A, nominal: 1000 }]): BayarDto =>
  ({ id_shift_kasir: 'sh-1', items, metode_pembayaran: 'TUNAI' }) as BayarDto;

/** Galat Prisma tiruan dari RAISE ... USING ERRCODE (bentuk yang sama dengan PrismaClientUnknownRequestError). */
const galatSql = (kode: string, pesan: string) =>
  Object.assign(new Error(`message: "${pesan}"`), { name: 'PrismaClientKnownRequestError', meta: { code: kode, message: pesan } });

interface Kunci { hash_body: string; status_http: number; respons: unknown }

function tenant(opsi: { lama?: Kunci | null; galatBayar?: Error; staf?: string | null } = {}) {
  const sql: string[] = [];
  const stafWhere: unknown[] = [];
  const disimpan: unknown[] = [];
  let lama = opsi.lama ?? null;
  const tx = {
    $executeRaw: async (s: TemplateStringsArray) => { sql.push(s.join('?')); return 0; },
    $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
      const q = s.join('?');
      sql.push(`${q}|${v.join(',')}`);
      if (q.includes('sp_bayar_tagihan')) {
        if (opsi.galatBayar) throw opsi.galatBayar;
        return [{ id: `p-${String(v[0])}` }];
      }
      return (v[0] as string[]).map((id) => ({
        id, no_kwitansi: `KW/${id}`, id_tagihan: id.slice(2), nama_siswa: 'Siswa', bulan: '2026-11', nominal_bayar: '1000',
        metode_pembayaran: 'TUNAI', created_at: new Date('2026-11-14T03:00:00Z'),
      }));
    },
    idempotencyKey: {
      findUnique: async () => lama,
      create: async ({ data }: { data: Kunci }) => { disimpan.push(data); lama = data; return data; },
    },
    staf: { findFirst: async (a: { where: unknown }) => { stafWhere.push(a.where); return opsi.staf === null ? null : { id: opsi.staf ?? 'st-1' }; } },
  };
  const t = { jenjang: 'SD' as Jenjang, transaksi: async (_a: unknown, fn: (x: typeof tx) => Promise<unknown>) => fn(tx) };
  return { t, sql, disimpan, stafWhere };
}

describe('KasirService.bayar: Idempotency-Key (USL-023)', () => {
  it('tanpa header atau format salah = 400, sebelum menyentuh database', async () => {
    const { t, sql } = tenant();
    const svc = new KasirService(t as never);
    await expect(svc.bayar(dto(), undefined, user('KASIR'), aktor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.bayar(dto(), 'pendek', user('KASIR'), aktor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.bayar(dto(), 'ada spasi di sini 123456', user('KASIR'), aktor)).rejects.toBeInstanceOf(BadRequestException);
    expect(sql).toEqual([]);
  });

  it('tagihan ganda dalam satu permintaan = 422', async () => {
    const { t } = tenant();
    await expect(new KasirService(t as never).bayar(dto([{ id_tagihan: A, nominal: 1 }, { id_tagihan: A, nominal: 2 }]), KUNCI, user('KASIR'), aktor))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('membayar urut id_tagihan (urutan lock §3.1), menyimpan kunci dengan status 201, lalu advisory lock lebih dulu', async () => {
    const { t, sql, disimpan } = tenant();
    const r = await new KasirService(t as never).bayar(dto(), KUNCI, user('KASIR'), aktor);
    expect(r.replay).toBe(false);
    expect(r.status).toBe(201);
    expect(r.hasil.data.pembayaran).toHaveLength(2);
    const bayar = sql.filter((q) => q.includes('sp_bayar_tagihan'));
    expect(bayar[0]).toContain(A);
    expect(bayar[1]).toContain(B);
    expect(sql[0]).toContain('pg_advisory_xact_lock');
    expect(disimpan).toEqual([expect.objectContaining({ id_petugas: 'u-kasir', kunci: KUNCI, status_http: 201, hash_body: hashBadan(dto()) })]);
  });

  it('kunci sama + isi sama: respons tersimpan dikembalikan apa adanya, tanpa memanggil sp_bayar_tagihan lagi', async () => {
    const data = { total: 3000, pembayaran: [] };
    const { t, sql } = tenant({ lama: { hash_body: hashBadan(dto()), status_http: 201, respons: { message: 'tersimpan', data } } });
    const r = await new KasirService(t as never).bayar(dto(), KUNCI, user('KASIR'), aktor);
    expect(r).toMatchObject({ replay: true, status: 201 });
    expect(r.hasil.data).toEqual(data);
    expect(r.hasil.message).toBe('tersimpan');
    expect(sql.some((q) => q.includes('sp_bayar_tagihan'))).toBe(false);
  });

  it('urutan item tidak mengubah hash (permintaan yang sama dikirim ulang dengan urutan lain tetap replay)', () => {
    expect(hashBadan(dto([{ id_tagihan: A, nominal: 1000 }, { id_tagihan: B, nominal: 2000 }]))).toBe(hashBadan(dto()));
    expect(hashBadan(dto([{ id_tagihan: A, nominal: 999 }, { id_tagihan: B, nominal: 2000 }]))).not.toBe(hashBadan(dto()));
  });

  it('kunci sama + isi berbeda = 422', async () => {
    const { t } = tenant({ lama: { hash_body: 'lain', status_http: 201, respons: { message: 'x', data: {} } } });
    await expect(new KasirService(t as never).bayar(dto(), KUNCI, user('KASIR'), aktor)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('galat bisnis (BT409) disimpan untuk replay; replay mengembalikan status dan pesan yang sama dengan penanda replay', async () => {
    const { t, disimpan } = tenant({ galatBayar: galatSql('BT409', 'Shift kasir tidak aktif atau bukan milik petugas ini') });
    await expect(new KasirService(t as never).bayar(dto(), KUNCI, user('KASIR'), aktor)).rejects.toThrow();
    expect(disimpan).toEqual([expect.objectContaining({ status_http: 409, respons: { message: 'Shift kasir tidak aktif atau bukan milik petugas ini' } })]);

    const { t: t2 } = tenant({ lama: disimpan[0] as Kunci });
    const e = await new KasirService(t2 as never).bayar(dto(), KUNCI, user('KASIR'), aktor).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(HttpException);
    expect((e as HttpException).getStatus()).toBe(409);
    expect((e as { replay?: boolean }).replay).toBe(true);
  });

  it('galat server (bukan 4xx) tidak disimpan', async () => {
    const { t, disimpan } = tenant({ galatBayar: new Error('koneksi putus') });
    await expect(new KasirService(t as never).bayar(dto(), KUNCI, user('KASIR'), aktor)).rejects.toThrow('koneksi putus');
    expect(disimpan).toEqual([]);
  });

  it('akun tanpa baris staf = 403', async () => {
    const { t } = tenant({ staf: null });
    await expect(new KasirService(t as never).bayar(dto(), KUNCI, user('KASIR'), aktor)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('hanya staf aktif yang dianggap kasir: staf nonaktif tidak bisa menerima uang walau token dan role-nya masih beredar (BUG-101)', async () => {
    const { t, stafWhere } = tenant({ staf: null });
    await expect(new KasirService(t as never).bayar(dto(), KUNCI, user('KASIR'), aktor)).rejects.toThrow(/staf kasir yang aktif/);
    expect(stafWhere[0]).toEqual({ id_user: 'u-kasir', deleted_at: null, is_active: true });
  });
});

describe('galatBisnis', () => {
  it('memetakan BT4xx dan HttpException 4xx; mengabaikan galat lain', () => {
    expect(galatBisnis(galatSql('BT422', 'Nominal pembayaran harus lebih dari 0'))).toEqual({ status: 422, pesan: 'Nominal pembayaran harus lebih dari 0' });
    expect(galatBisnis(new ConflictException('x'))).toEqual({ status: 409, pesan: 'x' });
    expect(galatBisnis(new HttpException('server', 500))).toBeNull();
    expect(galatBisnis(new Error('lain'))).toBeNull();
  });
});

describe('KasirService shift', () => {
  function tenantShift(ada: boolean) {
    const tx = {
      $executeRaw: async () => 0,
      staf: { findFirst: async () => ({ id: 'st-1' }) },
      shiftKasir: {
        findFirst: async () => (ada ? { id: 'sh-1' } : null),
        create: async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'sh-baru', waktu_buka: new Date('2026-11-14T01:00:00Z'), waktu_tutup: null, saldo_awal: data.saldo_awal, saldo_akhir: null,
          total_penerimaan: 0, status_shift: 'BUKA', catatan_penutupan: null,
        }),
      },
    };
    return { jenjang: 'SD' as Jenjang, transaksi: async (_a: unknown, fn: (x: typeof tx) => Promise<unknown>) => fn(tx) };
  }

  it('buka shift: sudah ada shift BUKA = 409; belum ada = shift baru dengan saldo awal', async () => {
    await expect(new KasirService(tenantShift(true) as never).bukaShift({}, user('KASIR'), aktor)).rejects.toBeInstanceOf(ConflictException);
    const r = await new KasirService(tenantShift(false) as never).bukaShift({ saldo_awal: 50000 }, user('KASIR'), aktor);
    expect(r.data).toMatchObject({ id: 'sh-baru', saldo_awal: 50000, status_shift: 'BUKA' });
  });
});

describe('KasirService.kwitansi (BUG-073, PRM-04)', () => {
  const barisKwitansi = {
    id: A, no_kwitansi: 'KW/SD/202611/0001', created_at: new Date('2026-11-23T04:00:00Z'), nominal_bayar: '150000',
    metode_pembayaran: 'TUNAI', no_referensi: null, catatan: null,
    id_siswa: 's-1', nama_siswa: 'Ani Lestari', nis: '2026001', nisn: '0012345678', nama_rombel: '1-A',
    id_tagihan: 't-1', jenis_tagihan: 'SPP Bulanan', bulan: '2026-11', nama_semester: 'Ganjil 2026/2027',
    nominal_tagihan: '150000', nominal_diskon: '0', total_tagihan: '150000', total_dibayar: '150000', sisa_tagihan: '0',
    status_tagihan: 'LUNAS', nama_petugas: 'Kasir SD',
  };

  function tenantKwitansi(opsi: { ada?: boolean; idSiswaUser?: string; anakOrtu?: boolean } = {}) {
    const db = {
      $queryRaw: async () => (opsi.ada === false ? [] : [barisKwitansi]),
      siswa: { findFirst: async () => (opsi.idSiswaUser ? { id: opsi.idSiswaUser } : null) },
      siswaOrtu: { findFirst: async () => (opsi.anakOrtu ? { id: 'so-1' } : null) },
    };
    const yayasan = {
      masterYayasan: { findFirst: async () => ({ nama_yayasan: 'Yaspend Bina Taruna Jaya', alamat: 'Jl. Marelan Raya III No. 100' }) },
      unitJenjang: { findUnique: async () => ({ nama_jenjang: 'SD Swasta Bina Taruna', alamat: 'Jl. Marelan Raya III No. 100' }) },
    };
    return { jenjang: 'SD' as Jenjang, db, yayasan };
  }

  it('pembayaran tidak ditemukan = 404', async () => {
    await expect(new KasirService(tenantKwitansi({ ada: false }) as never).kwitansi('p-hilang', user('KASIR')))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('kasir mendapat data kwitansi lengkap dengan sekolah, petugas, dan QR verifikasi bertanda HMAC', async () => {
    const lamaSecret = process.env.HMAC_SIGNATURE_SECRET;
    process.env.HMAC_SIGNATURE_SECRET = 'rahasia-uji-kwitansi';
    try {
      const r = await new KasirService(tenantKwitansi() as never).kwitansi(A, user('KASIR'));
      expect(r.data).toMatchObject({
        id: A,
        no_kwitansi: 'KW/SD/202611/0001',
        nominal_bayar: 150000,
        siswa: { id: 's-1', nama_lengkap: 'Ani Lestari', nama_rombel: '1-A' },
        tagihan: { jenis_tagihan: 'SPP Bulanan', bulan: '2026-11', total_tagihan: 150000, sisa_tagihan: 0, status_tagihan: 'LUNAS' },
        petugas: { nama_lengkap: 'Kasir SD' },
        sekolah: { jenjang: 'SD', nama_yayasan: 'Yaspend Bina Taruna Jaya', nama_unit: 'SD Swasta Bina Taruna' },
      });
      expect(r.data.verifikasi?.qr_data_url).toMatch(/^data:image\/png;base64,/);
      expect(r.data.verifikasi?.url).toContain('/verifikasi/');
      expect(uraiTokenKwitansi(r.data.verifikasi?.token ?? '')).toMatchObject({ jenjang: 'SD', idPembayaran: A });
    } finally {
      if (lamaSecret === undefined) delete process.env.HMAC_SIGNATURE_SECRET;
      else process.env.HMAC_SIGNATURE_SECRET = lamaSecret;
    }
  });

  it('SISWA dan ORANG_TUA hanya boleh mengakses kwitansi miliknya/anaknya (selainnya 403)', async () => {
    await expect(new KasirService(tenantKwitansi({ idSiswaUser: 's-lain' }) as never).kwitansi(A, user('SISWA', 'u-siswa')))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(new KasirService(tenantKwitansi({ idSiswaUser: 's-1' }) as never).kwitansi(A, user('SISWA', 'u-siswa')))
      .resolves.toMatchObject({ data: { id: A } });
    await expect(new KasirService(tenantKwitansi({ anakOrtu: false }) as never).kwitansi(A, user('ORANG_TUA', 'u-ortu')))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(new KasirService(tenantKwitansi({ anakOrtu: true }) as never).kwitansi(A, user('ORANG_TUA', 'u-ortu')))
      .resolves.toMatchObject({ data: { id: A } });
  });
});
