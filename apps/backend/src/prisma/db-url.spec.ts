import { bacaUkuranPool, normalisasiHostLokal, urlUntukSchema } from './db-url';

describe('normalisasiHostLokal (BUG-048)', () => {
  it('mengganti localhost menjadi 127.0.0.1 dan mempertahankan kredensial, port, database, dan parameter', () => {
    const hasil = new URL(normalisasiHostLokal('postgresql://siakad_app:rahasia%23@localhost:5432/siakad_dev?schema=schema_sd'));
    expect(hasil.hostname).toBe('127.0.0.1');
    expect(hasil.port).toBe('5432');
    expect(hasil.username).toBe('siakad_app');
    expect(hasil.password).toBe('rahasia%23');
    expect(hasil.pathname).toBe('/siakad_dev');
    expect(hasil.searchParams.get('schema')).toBe('schema_sd');
  });

  it('tidak menyentuh host selain localhost (service Docker, IP, domain)', () => {
    for (const host of ['postgres', '10.0.0.5', 'db.contoh.id', '127.0.0.1']) {
      expect(new URL(normalisasiHostLokal(`postgresql://u:p@${host}:5432/d`)).hostname).toBe(host);
    }
  });

  it('tidak mengubah nama pengguna atau database yang kebetulan memuat kata localhost', () => {
    const hasil = new URL(normalisasiHostLokal('postgresql://localhost:p@db.contoh.id:5432/localhost'));
    expect(hasil.hostname).toBe('db.contoh.id');
    expect(hasil.username).toBe('localhost');
    expect(hasil.pathname).toBe('/localhost');
  });
});

describe('bacaUkuranPool', () => {
  it('menggunakan bawaan bila kosong atau tidak sah', () => {
    expect(bacaUkuranPool(undefined, 3, 20)).toBe(3);
    expect(bacaUkuranPool('  ', 3, 20)).toBe(3);
    expect(bacaUkuranPool('0', 3, 20)).toBe(3);
    expect(bacaUkuranPool('-2', 3, 20)).toBe(3);
    expect(bacaUkuranPool('3.5', 3, 20)).toBe(3);
    expect(bacaUkuranPool('abc', 3, 20)).toBe(3);
  });

  it('menerima bilangan bulat valid dan membatasinya sampai maks', () => {
    expect(bacaUkuranPool(' 5 ', 3, 20)).toBe(5);
    expect(bacaUkuranPool('50', 3, 20)).toBe(20);
  });
});

describe('urlUntukSchema (PgBouncer multi-schema)', () => {
  it('tanpa pgbouncer=true mempertahankan nama database dan menambahkan schema, connection_limit, serta pool_timeout', () => {
    const u = new URL(urlUntukSchema('postgresql://siakad_app:rahasia%23@localhost:5432/siakad_dev', 'schema_sd', 5));
    expect(u.hostname).toBe('127.0.0.1');
    expect(u.pathname).toBe('/siakad_dev');
    expect(u.password).toBe('rahasia%23');
    expect(u.searchParams.get('schema')).toBe('schema_sd');
    expect(u.searchParams.get('connection_limit')).toBe('5');
    expect(u.searchParams.get('pool_timeout')).toBe('15');
  });

  it('dengan pgbouncer=true memetakan pathname ke alias per-schema termasuk yayasan dan demo secara idempoten', () => {
    const yay = new URL(urlUntukSchema('postgresql://siakad_app:p@10.10.0.2:6432/siakad?pgbouncer=true', 'schema_yayasan', 15));
    expect(yay.pathname).toBe('/siakad_yayasan');
    expect(yay.searchParams.get('pgbouncer')).toBe('true');
    expect(yay.searchParams.get('schema')).toBe('schema_yayasan');
    expect(yay.searchParams.get('connection_limit')).toBe('15');

    const demo = new URL(urlUntukSchema('postgresql://siakad_app:p@10.10.0.2:6432/siakad?pgbouncer=true', 'schema_demo', 15));
    expect(demo.pathname).toBe('/siakad_demo');
    expect(demo.searchParams.get('schema')).toBe('schema_demo');

    const ulang = new URL(urlUntukSchema('postgresql://siakad_app:p@10.10.0.2:6432/siakad_sd?pgbouncer=true', 'schema_sd', 15));
    expect(ulang.pathname).toBe('/siakad_sd');
  });
});
