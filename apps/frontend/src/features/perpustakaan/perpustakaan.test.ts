import type { PeminjamanItem } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  adalahDenda,
  adalahPetugasPustaka,
  FORM_BUKU_AWAL,
  keBodyBuatBuku,
  keBodyKategori,
  keBodyKembali,
  keBodyPinjam,
  keBodyUbahBuku,
  keteranganJatuhTempo,
  persenTersedia,
  tambahHari,
  validasiBuku,
  validasiKategori,
  validasiKodeEksemplar,
  validasiPinjam,
  type FormBukuNilai,
  type FormPinjamNilai,
} from './perpustakaan';

const HARI = '2026-11-29';

const pinjaman = (o: Partial<PeminjamanItem> = {}): PeminjamanItem => ({
  id: 'pm-1',
  id_peminjam: 'u-1',
  nama_peminjam: 'Budi',
  username_peminjam: '1234567890',
  kode_jenjang: 'SMA',
  id_eksemplar: 'ek-1',
  kode_eksemplar: 'BK-001/1',
  id_buku: 'b-1',
  judul_buku: 'Laskar Pelangi',
  id_petugas_pinjam: null,
  nama_petugas_pinjam: null,
  id_petugas_kembali: null,
  nama_petugas_kembali: null,
  tgl_pinjam: '2026-11-22',
  tgl_wajib_kembali: '2026-11-29',
  tgl_kembali: null,
  status_peminjaman: 'DIPINJAM',
  terlambat: false,
  hari_terlambat: 0,
  denda: 0,
  estimasi_denda: 0,
  catatan: null,
  created_at: '2026-11-22T01:00:00.000Z',
  updated_at: '2026-11-22T01:00:00.000Z',
  ...o,
});

const buku = (o: Partial<FormBukuNilai> = {}): FormBukuNilai => ({ ...FORM_BUKU_AWAL, id_kategori: 'k-1', judul: 'Laskar Pelangi', ...o });
const pinjam = (o: Partial<FormPinjamNilai> = {}): FormPinjamNilai => ({ id_peminjam: 'u-1', kode_eksemplar: 'bk-001/1', tgl_wajib_kembali: '', catatan: '', ...o });

describe('tanggal dan jatuh tempo', () => {
  it('tambahHari melewati pergantian bulan dan tahun', () => {
    expect(tambahHari('2026-11-29', 7)).toBe('2026-12-06');
    expect(tambahHari('2026-12-30', 3)).toBe('2027-01-02');
    expect(tambahHari('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('keteranganJatuhTempo: terlambat, hari ini, sisa hari, dan selesai', () => {
    expect(keteranganJatuhTempo(pinjaman({ hari_terlambat: 3, status_peminjaman: 'TERLAMBAT' }), HARI)).toBe('terlambat 3 hari');
    expect(keteranganJatuhTempo(pinjaman(), HARI)).toBe('jatuh tempo hari ini');
    expect(keteranganJatuhTempo(pinjaman({ tgl_wajib_kembali: '2026-12-02' }), HARI)).toBe('sisa 3 hari');
    expect(keteranganJatuhTempo(pinjaman({ tgl_kembali: '2026-11-28', status_peminjaman: 'DIKEMBALIKAN' }), HARI)).toBe('');
    expect(keteranganJatuhTempo(pinjaman({ status_peminjaman: 'HILANG' }), HARI)).toBe('');
  });

  it('persenTersedia membulatkan dan aman untuk nol eksemplar', () => {
    expect(persenTersedia({ jumlah_eksemplar: 3, jumlah_tersedia: 1 })).toBe(33);
    expect(persenTersedia({ jumlah_eksemplar: 0, jumlah_tersedia: 0 })).toBe(0);
  });
});

describe('kategori', () => {
  it('kode otomatis huruf besar; pola dan panjang diperiksa', () => {
    expect(validasiKategori({ kode_kategori: 'fiksi', nama_kategori: 'Fiksi' })).toEqual([]);
    expect(validasiKategori({ kode_kategori: 'a', nama_kategori: 'Fiksi' })[0]?.field).toBe('kode_kategori');
    expect(validasiKategori({ kode_kategori: 'FIK SI', nama_kategori: 'Fiksi' })[0]?.field).toBe('kode_kategori');
    expect(validasiKategori({ kode_kategori: 'FIK', nama_kategori: 'F' })[0]?.field).toBe('nama_kategori');
    expect(keBodyKategori({ kode_kategori: ' fiksi ', nama_kategori: ' Fiksi ' })).toEqual({ kode_kategori: 'FIKSI', nama_kategori: 'Fiksi' });
  });
});

describe('buku', () => {
  it('lolos untuk isian minimal, kategori dan judul wajib', () => {
    expect(validasiBuku(buku())).toEqual([]);
    expect(validasiBuku(buku({ id_kategori: '', judul: ' ' })).map((g) => g.field)).toEqual(['id_kategori', 'judul']);
  });

  it('ISBN, tahun, dan batas panjang', () => {
    expect(validasiBuku(buku({ isbn: '123' }))[0]?.field).toBe('isbn');
    expect(validasiBuku(buku({ tahun_terbit: '1899' }))[0]?.field).toBe('tahun_terbit');
    expect(validasiBuku(buku({ tahun_terbit: '20x6' }))[0]?.field).toBe('tahun_terbit');
    expect(validasiBuku(buku({ tahun_terbit: '2005' }))).toEqual([]);
    expect(validasiBuku(buku({ judul: 'j'.repeat(256) }))[0]?.field).toBe('judul');
    expect(validasiBuku(buku({ lokasi_rak: 'r'.repeat(51) }))[0]?.field).toBe('lokasi_rak');
  });

  it('buat: tidak mengirim kolom opsional kosong, tahun menjadi angka', () => {
    const b = keBodyBuatBuku(buku({ pengarang: ' Andrea Hirata ', tahun_terbit: '2005' }));
    expect(b).toEqual({ id_kategori: 'k-1', judul: 'Laskar Pelangi', pengarang: 'Andrea Hirata', tahun_terbit: 2005 });
  });

  it('ubah: kolom yang dikosongkan dikirim null', () => {
    expect(keBodyUbahBuku(buku({ isbn: '', tahun_terbit: '' }))).toEqual({
      id_kategori: 'k-1',
      judul: 'Laskar Pelangi',
      isbn: null,
      pengarang: null,
      penerbit: null,
      tahun_terbit: null,
      lokasi_rak: null,
    });
  });

  it('validasiKodeEksemplar menerima garis miring dan huruf kecil (dinormalkan)', () => {
    expect(validasiKodeEksemplar('bk-001/1')).toBeNull();
    expect(validasiKodeEksemplar('B')).not.toBeNull();
    expect(validasiKodeEksemplar('BK 001')).not.toBeNull();
  });
});

describe('sirkulasi', () => {
  it('validasiPinjam: peminjam, kode, dan batas kembali', () => {
    expect(validasiPinjam(pinjam(), HARI)).toEqual([]);
    expect(validasiPinjam(pinjam({ id_peminjam: '', kode_eksemplar: '' }), HARI).map((g) => g.field)).toEqual(['id_peminjam', 'kode_eksemplar']);
    expect(validasiPinjam(pinjam({ tgl_wajib_kembali: '2026-11-28' }), HARI)[0]?.field).toBe('tgl_wajib_kembali');
    expect(validasiPinjam(pinjam({ tgl_wajib_kembali: HARI }), HARI)).toEqual([]);
    expect(validasiPinjam(pinjam({ catatan: 'c'.repeat(501) }), HARI)[0]?.field).toBe('catatan');
  });

  it('keBodyPinjam menormalkan kode dan membuang tanggal serta catatan kosong', () => {
    expect(keBodyPinjam(pinjam())).toEqual({ id_peminjam: 'u-1', kode_eksemplar: 'BK-001/1' });
    expect(keBodyPinjam(pinjam({ tgl_wajib_kembali: '2026-12-06', catatan: ' bawa pulang ' }))).toEqual({
      id_peminjam: 'u-1',
      kode_eksemplar: 'BK-001/1',
      tgl_wajib_kembali: '2026-12-06',
      catatan: 'bawa pulang',
    });
  });

  it('keBodyKembali: kondisi baik tidak dikirim, rusak dan hilang dikirim', () => {
    expect(keBodyKembali('BAIK', '')).toEqual({});
    expect(keBodyKembali('RUSAK_RINGAN', ' sampul sobek ')).toEqual({ kondisi: 'RUSAK_RINGAN', catatan: 'sampul sobek' });
    expect(keBodyKembali('HILANG', '')).toEqual({ kondisi: 'HILANG' });
  });

  it('adalahDenda bila denda atau estimasi denda lebih dari nol', () => {
    expect(adalahDenda(pinjaman())).toBe(false);
    expect(adalahDenda(pinjaman({ estimasi_denda: 3000 }))).toBe(true);
    expect(adalahDenda(pinjaman({ denda: 1000 }))).toBe(true);
  });
});

describe('peran petugas', () => {
  it('pustakawan, TU, admin unit, dan super admin; peran lain bukan petugas', () => {
    for (const r of ['PUSTAKAWAN', 'STAF_TU', 'ADMIN_JENJANG', 'SUPER_ADMIN'] as const) expect(adalahPetugasPustaka([r])).toBe(true);
    for (const r of ['SISWA', 'GURU', 'KEPALA_SEKOLAH'] as const) expect(adalahPetugasPustaka([r])).toBe(false);
  });
});
