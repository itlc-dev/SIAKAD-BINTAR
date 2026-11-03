import { validateEnv } from './env';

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

  it('lolos jika lengkap', () => {
    expect(() => validateEnv({ DATABASE_URL: 'postgresql://a:b@h:5432/d' })).not.toThrow();
  });
});
