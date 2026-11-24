import { bacaUkuranPool, normalisasiHostLokal } from './db-url';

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
