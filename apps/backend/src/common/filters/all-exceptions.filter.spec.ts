import { type ArgumentsHost, ConflictException, Logger } from '@nestjs/common';
import { AllExceptionsFilter, fromDatabase } from './all-exceptions.filter';

/** Bentuk galat Prisma: raw SQL (P2010) membawa SQLSTATE di meta.code; galat tak dikenal hanya di pesan. */
const raw = (code: string, message = 'galat') => ({ name: 'PrismaClientKnownRequestError', code: 'P2010', message, meta: { code, message } });
const dikenal = (code: string) => ({ name: 'PrismaClientKnownRequestError', code, message: 'galat' });
const takDikenal = (message: string) => ({ name: 'PrismaClientUnknownRequestError', message });

describe('fromDatabase (BUG-020, CLAUDE.md §3.1)', () => {
  it('bukan galat Prisma: null', () => {
    expect(fromDatabase(new Error('x'))).toBeNull();
    expect(fromDatabase({ name: 'TypeError', code: 'P2002' })).toBeNull();
  });

  it('kode RAISE BTxxx: status dari angka, pesan dari database', () => {
    expect(fromDatabase(raw('BT423', 'ERROR: Rapor sudah terkunci'))).toEqual({ status: 423, message: 'Rapor sudah terkunci' });
    expect(fromDatabase(raw('BT403', 'Aktor tidak berhak'))).toEqual({ status: 403, message: 'Aktor tidak berhak' });
    expect(fromDatabase(takDikenal('db error: BT409 message: "Melebihi sisa tagihan"'))).toEqual({ status: 409, message: 'Melebihi sisa tagihan' });
  });

  it('23514 (CHECK): 422 dengan nama constraint', () => {
    expect(fromDatabase(raw('23514', 'new row violates check constraint "ck_penempatan_status"'))).toEqual({
      status: 422, message: 'Data tidak memenuhi aturan: ck_penempatan_status',
    });
    // Galat yang tidak dikenali Prisma: SQLSTATE hanya ada di pesan.
    expect(fromDatabase(takDikenal('PostgresError { code: "23514", message: "violates check constraint \\"ck_x\\"" }'))?.status).toBe(422);
  });

  it('23502 dan P2011 (NOT NULL, mis. PATCH dengan null): 422 dengan nama kolom, bukan 500 (BUG-029)', () => {
    expect(fromDatabase(raw('23502', 'null value in column "nama_lengkap" of relation "siswa" violates not-null constraint'))).toEqual({
      status: 422, message: 'Field nama_lengkap wajib diisi',
    });
    expect(fromDatabase({ name: 'PrismaClientKnownRequestError', code: 'P2011', message: 'Null constraint violation' }))
      .toEqual({ status: 422, message: 'Ada field wajib yang kosong' });
  });

  it('PrismaClientValidationError "must not be null" (ditolak klien Prisma sebelum ke database): 422 dengan nama field (BUG-029)', () => {
    const galat = { name: 'PrismaClientValidationError', message: 'Invalid `tx.siswa.update()` invocation:\n  data: {\n    nama_lengkap: null\n  }\n\nArgument `nama_lengkap` must not be null.' };
    expect(fromDatabase(galat)).toEqual({ status: 422, message: 'Field nama_lengkap wajib diisi' });
    // Galat validasi Prisma lain tetap bukan urusan filter ini (jatuh ke 500).
    expect(fromDatabase({ name: 'PrismaClientValidationError', message: 'Unknown argument `foo`' })).toBeNull();
  });

  it('23P01 (EXCLUDE): 409', () => {
    expect(fromDatabase(raw('23P01'))).toEqual({ status: 409, message: 'Rentang bertabrakan dengan data yang sudah ada' });
  });

  it('42501 (privilese): 403 dan ditandai alarm', () => {
    expect(fromDatabase(raw('42501', 'permission denied for table rapor'))).toEqual({
      status: 403, message: 'Anda tidak berhak mengubah data ini', alarm: true,
    });
  });

  it('40001, 40P01, P2034 (serialisasi/deadlock setelah retry) dan 55P03 (lock_not_available): 409', () => {
    for (const e of [raw('40001'), raw('40P01'), dikenal('P2034'), raw('55P03')]) expect(fromDatabase(e)?.status).toBe(409);
  });

  it('57014 (statement timeout): 503', () => {
    expect(fromDatabase(raw('57014'))).toEqual({ status: 503, message: 'Permintaan terlalu lama, coba lagi' });
  });

  it('P2002 dan 23505 (unik): 409 "Data sudah ada"', () => {
    expect(fromDatabase(dikenal('P2002'))).toEqual({ status: 409, message: 'Data sudah ada' });
    expect(fromDatabase(raw('23505'))).toEqual({ status: 409, message: 'Data sudah ada' });
  });

  it('P2003 dan 23503 (FK): 409 "Data masih dipakai data lain"', () => {
    expect(fromDatabase(dikenal('P2003'))).toEqual({ status: 409, message: 'Data masih dipakai data lain' });
    expect(fromDatabase(raw('23503'))).toEqual({ status: 409, message: 'Data masih dipakai data lain' });
  });

  it('P2025: 404', () => {
    expect(fromDatabase(dikenal('P2025'))).toEqual({ status: 404, message: 'Data tidak ditemukan' });
  });

  it('kode lain: null (jatuh ke 500)', () => {
    expect(fromDatabase(raw('XX000'))).toBeNull();
    expect(fromDatabase(dikenal('P1001'))).toBeNull();
  });
});

describe('AllExceptionsFilter', () => {
  const jalankan = (exception: unknown) => {
    let status = 0;
    let body: unknown;
    const res = { status: (s: number) => { status = s; return res; }, json: (b: unknown) => { body = b; } };
    const host = { switchToHttp: () => ({ getResponse: () => res }) } as unknown as ArgumentsHost;
    new AllExceptionsFilter().catch(exception, host);
    return { status, body };
  };

  // jest global tidak ada pada mode ESM: Logger.error disadap manual dan dipulihkan setelah tiap tes.
  const asli = Logger.prototype.error;
  let tercatat = 0;
  beforeEach(() => {
    tercatat = 0;
    Logger.prototype.error = function () { tercatat++; };
  });
  afterEach(() => { Logger.prototype.error = asli; });

  it('galat FK menjadi 409 berenvelope, bukan 500', () => {
    expect(jalankan(dikenal('P2003'))).toEqual({
      status: 409, body: { success: false, message: 'Data masih dipakai data lain', data: null, meta: null, errors: null },
    });
  });

  it('42501 dicatat level error; galat database biasa tidak', () => {
    expect(jalankan(raw('42501')).status).toBe(403);
    expect(tercatat).toBe(1);
    jalankan(raw('23514'));
    expect(tercatat).toBe(1);
  });

  it('HttpException tetap memakai status dan pesannya', () => {
    expect(jalankan(new ConflictException('Bentrok'))).toEqual({
      status: 409, body: { success: false, message: 'Bentrok', data: null, meta: null, errors: null },
    });
  });

  it('galat tak dikenal: 500 dengan pesan umum, detail hanya di log', () => {
    const { status, body } = jalankan(new Error('rahasia internal'));
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain('rahasia internal');
    expect(tercatat).toBe(1);
  });
});
