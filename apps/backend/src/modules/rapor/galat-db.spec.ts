import { petakanGalatDb } from './galat-db';

class PrismaClientKnownRequestError extends Error {
  constructor(message: string, readonly code: string, readonly meta?: { code?: string; message?: string }) {
    super(message);
    this.name = 'PrismaClientKnownRequestError';
  }
}

describe('petakanGalatDb', () => {
  it('kode BT4xx dari RAISE menjadi status HTTP dan pesan bersih', () => {
    const e = new PrismaClientKnownRequestError('Raw query failed', 'P2010', { code: 'BT422', message: 'ERROR: Nilai rapor belum lengkap (2 dari 14 mapel kosong)' });
    expect(petakanGalatDb(e)).toEqual({ status: 422, pesan: 'Nilai rapor belum lengkap (2 dari 14 mapel kosong)' });
    expect(petakanGalatDb(new PrismaClientKnownRequestError('x', 'P2010', { code: 'BT423', message: 'Record terkunci' }))?.status).toBe(423);
    expect(petakanGalatDb(new PrismaClientKnownRequestError('x', 'P2010', { code: 'BT403', message: 'Hanya kepala sekolah' }))?.status).toBe(403);
  });

  it('membaca kode dan pesan dari teks galat bila meta tidak ada', () => {
    const e = new PrismaClientKnownRequestError('Raw query failed. Code: `BT409`. Message: `db error: ERROR: x`, message: "Rapor berstatus DRAFT"', 'P2010');
    expect(petakanGalatDb(e)).toEqual({ status: 409, pesan: 'Rapor berstatus DRAFT' });
  });

  it('42501 (privilese) menjadi 403', () => {
    expect(petakanGalatDb(new PrismaClientKnownRequestError('x', 'P2010', { code: '42501', message: 'permission denied' }))).toEqual({ status: 403, pesan: 'Anda tidak berhak melakukan ini' });
  });

  it('galat lain (bukan Prisma, atau SQLSTATE tak dikenal) tidak dipetakan', () => {
    expect(petakanGalatDb(new Error('koneksi putus'))).toBeNull();
    expect(petakanGalatDb(new PrismaClientKnownRequestError('x', 'P2010', { code: '22P02', message: 'invalid uuid' }))).toBeNull();
    expect(petakanGalatDb(null)).toBeNull();
    expect(petakanGalatDb('teks')).toBeNull();
  });
});
