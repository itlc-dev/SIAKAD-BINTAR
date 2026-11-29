import { describe, expect, it } from 'vitest';
import { ekstrakToken, tokenSah } from './token';

const UUID = '3f2b8c1e-9d4a-4e6b-8a7c-1b2c3d4e5f60';
const HMAC = 'a'.repeat(64);
const DOK = `${UUID}.${HMAC}`;
const KW = `kw-sma-${UUID}.${HMAC}`;

describe('tokenSah', () => {
  it('menerima token dokumen dan kwitansi, tanpa membedakan huruf besar', () => {
    expect(tokenSah(DOK)).toBe(true);
    expect(tokenSah(KW)).toBe(true);
    expect(tokenSah(DOK.toUpperCase())).toBe(true);
  });

  it('menolak bentuk lain', () => {
    expect(tokenSah('')).toBe(false);
    expect(tokenSah(UUID)).toBe(false);
    expect(tokenSah(`${UUID}.${'a'.repeat(63)}`)).toBe(false);
    expect(tokenSah(`${UUID}.${'z'.repeat(64)}`)).toBe(false);
    expect(tokenSah(`kw-${UUID}.${HMAC}`)).toBe(false);
  });
});

describe('ekstrakToken', () => {
  it('token mentah dengan spasi di tepi', () => {
    expect(ekstrakToken(`  ${DOK}  `)).toBe(DOK);
    expect(ekstrakToken(KW)).toBe(KW);
  });

  it('tautan verifikasi lengkap, dengan query atau hash', () => {
    expect(ekstrakToken(`https://verifikasi.sekolah.test/verifikasi/${DOK}`)).toBe(DOK);
    expect(ekstrakToken(`https://api.sekolah.test/verifikasi/${KW}?x=1#a`)).toBe(KW);
    expect(ekstrakToken(`/verifikasi/${encodeURIComponent(DOK)}`)).toBe(DOK);
  });

  it('isian kosong, acak, atau berformat salah menghasilkan null', () => {
    expect(ekstrakToken('')).toBeNull();
    expect(ekstrakToken('   ')).toBeNull();
    expect(ekstrakToken('halo dunia')).toBeNull();
    expect(ekstrakToken('https://x.test/verifikasi/bukan-token')).toBeNull();
    expect(ekstrakToken('%E0%A4%A')).toBeNull();
  });
});
