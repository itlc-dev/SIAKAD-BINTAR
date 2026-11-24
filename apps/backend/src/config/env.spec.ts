import { bacaCorsOrigins, validateEnv } from './env';

describe('validateEnv', () => {
  it('menyebut nama variabel yang kosong', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });

  it('menolak DATABASE_URL yang bukan URL', () => {
    expect(() => validateEnv({ DATABASE_URL: 'bukan-url' })).toThrow(/bukan URL/);
  });

  it('di produksi mewajibkan secret dan REDIS_URL', () => {
    expect(() => validateEnv({ DATABASE_URL: 'postgresql://a:b@h:5432/d', NODE_ENV: 'production' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('di produksi mewajibkan kunci enkripsi NIK (D29)', () => {
    const dasar = {
      DATABASE_URL: 'postgresql://a:b@h:5432/d', NODE_ENV: 'production', REDIS_URL: 'r', JWT_ACCESS_SECRET: 'a', JWT_REFRESH_SECRET: 'b',
      HMAC_SIGNATURE_SECRET: 'c', CORS_ORIGINS: 'x', PUBLIC_API_URL: 'y',
    };
    expect(() => validateEnv(dasar)).toThrow(/NIK_ENCRYPTION_KEY, NIK_HMAC_KEY/);
    expect(() => validateEnv({ ...dasar, NIK_ENCRYPTION_KEY: 'k1', NIK_HMAC_KEY: 'k2' })).not.toThrow();
  });

  it('lolos jika lengkap', () => {
    expect(() => validateEnv({ DATABASE_URL: 'postgresql://a:b@h:5432/d' })).not.toThrow();
  });
});

describe('bacaCorsOrigins', () => {
  it('mengembalikan false bila env kosong atau hanya spasi/koma', () => {
    expect(bacaCorsOrigins(undefined)).toBe(false);
    expect(bacaCorsOrigins('')).toBe(false);
    expect(bacaCorsOrigins(' ,  , ')).toBe(false);
  });

  it('memangkas spasi di sekitar koma dan membuang entri kosong', () => {
    expect(bacaCorsOrigins(' https://sd.contoh.id , https://smktr.contoh.id, ,https://admin.contoh.id ')).toEqual([
      'https://sd.contoh.id',
      'https://smktr.contoh.id',
      'https://admin.contoh.id',
    ]);
  });
});
