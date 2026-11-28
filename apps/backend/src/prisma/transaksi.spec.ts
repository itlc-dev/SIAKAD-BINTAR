import { denganRetry } from './transaksi';

describe('denganRetry (F4-12 / API_AND_DB_LOGIC.md §6.2)', () => {
  it('langsung mengembalikan hasil tanpa retry bila percobaan pertama berhasil', async () => {
    let kali = 0;
    const hasil = await denganRetry(async () => {
      kali++;
      return 'ok';
    });
    expect(hasil).toBe('ok');
    expect(kali).toBe(1);
  });

  it.each([
    ['P2034 (Prisma serialization)', { name: 'PrismaClientKnownRequestError', code: 'P2034', message: 'Transaction failed' }],
    ['40001 (meta.code)', { name: 'PrismaClientKnownRequestError', code: 'P2010', meta: { code: '40001' } }],
    ['40P01 (deadlock via pesan unknown error)', { name: 'PrismaClientUnknownRequestError', message: 'PostgresError { code: "40P01" }' }],
  ])('mengulang pada %s lalu berhasil pada percobaan berikutnya dengan backoff + jitter', async (_label, err) => {
    const jeda: number[] = [];
    let kali = 0;
    const hasil = await denganRetry(
      async () => {
        kali++;
        if (kali < 3) throw err;
        return 42;
      },
      3,
      { tunggu: async (ms) => { jeda.push(ms); }, acak: () => 0.5 },
    );
    expect(hasil).toBe(42);
    expect(kali).toBe(3);
    expect(jeda).toEqual([20 * 2 ** 1 + 15, 20 * 2 ** 2 + 15]);
  });

  it('berhenti dan melempar galat terakhir setelah mencapai batas maksimum', async () => {
    const err = { code: 'P2034', message: 'write conflict' };
    let kali = 0;
    await expect(
      denganRetry(
        async () => {
          kali++;
          throw err;
        },
        3,
        { tunggu: async () => undefined, acak: () => 0 },
      ),
    ).rejects.toBe(err);
    expect(kali).toBe(3);
  });

  it('tidak mengulang galat non-serialisasi seperti P2002 atau BT422', async () => {
    const err = { code: 'P2002', message: 'unik' };
    let kali = 0;
    let ditunggu = false;
    await expect(
      denganRetry(
        async () => {
          kali++;
          throw err;
        },
        3,
        { tunggu: async () => { ditunggu = true; } },
      ),
    ).rejects.toBe(err);
    expect(kali).toBe(1);
    expect(ditunggu).toBe(false);
  });
});
