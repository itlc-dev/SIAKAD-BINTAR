import type { Aset } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  dariAsetKeForm,
  FORM_ASET_AWAL,
  formatRupiah,
  formPemeliharaanAwal,
  keBodyCreateAset,
  keBodyCreatePemeliharaan,
  keBodyUpdateAset,
  parseNominalOpsional,
  totalBiayaPemeliharaan,
  validasiFormAset,
  validasiFormPemeliharaan,
  warnaKondisiAset,
  warnaStatusAset,
} from './aset-form';

const contohAset = (o: Partial<Aset> = {}): Aset => ({
  id: 'a-1',
  kode_aset: 'INV-LAB-001',
  nama_aset: 'Komputer Lab',
  id_kategori: 'kat-1',
  kategori: { id: 'kat-1', kode_kategori: 'ELK', nama_kategori: 'Elektronik' },
  id_ruangan: 'rg-1',
  ruangan: { id: 'rg-1', kode_ruangan: 'LAB-1', nama_ruangan: 'Lab Komputer 1' },
  merk: 'Lenovo',
  tahun_perolehan: 2025,
  harga_perolehan: 7500000,
  sumber_dana: 'BOS',
  kondisi: 'BAIK',
  status: 'AKTIF',
  catatan: 'Meja depan',
  created_at: '2026-11-01T00:00:00.000Z',
  updated_at: '2026-11-01T00:00:00.000Z',
  ...o,
});

describe('parseNominalOpsional & formatRupiah', () => {
  it('menerima kosong, bilangan bulat, dan maksimal 2 desimal (koma atau titik)', () => {
    expect(parseNominalOpsional('')).toBeNull();
    expect(parseNominalOpsional('  ')).toBeNull();
    expect(parseNominalOpsional('0')).toBe(0);
    expect(parseNominalOpsional('1500000')).toBe(1500000);
    expect(parseNominalOpsional('250000,75')).toBe(250000.75);
    expect(parseNominalOpsional('250000.5')).toBe(250000.5);
  });

  it('menolak angka negatif, huruf, dan lebih dari 2 desimal', () => {
    expect(parseNominalOpsional('-100')).toBe('TIDAK_VALID');
    expect(parseNominalOpsional('12.345')).toBe('TIDAK_VALID');
    expect(parseNominalOpsional('abc')).toBe('TIDAK_VALID');
  });

  it('memformat rupiah Indonesia dan null sebagai strip', () => {
    expect(formatRupiah(null)).toBe('-');
    expect(formatRupiah(undefined)).toBe('-');
    expect(formatRupiah(1500000)).toBe('Rp 1.500.000');
  });
});

describe('validasiFormAset & builder payload', () => {
  it('mewajibkan kode_aset, nama_aset, id_kategori, kondisi, dan status', () => {
    const galat = validasiFormAset({ ...FORM_ASET_AWAL, kondisi: '', status: '' });
    expect(galat.map((g) => g.field)).toEqual(['kode_aset', 'nama_aset', 'id_kategori', 'kondisi', 'status']);
  });

  it('memvalidasi rentang tahun perolehan dan harga perolehan', () => {
    const galat = validasiFormAset({
      ...FORM_ASET_AWAL,
      kode_aset: 'K-1',
      nama_aset: 'Proyektor',
      id_kategori: 'kat-1',
      tahun_perolehan: '1850',
      harga_perolehan: '-50',
    });
    expect(galat.map((g) => g.field)).toEqual(['tahun_perolehan', 'harga_perolehan']);
  });

  it('POST mengabaikan field opsional kosong; PATCH mengirim null untuk kolom opsional kosong', () => {
    const createBody = keBodyCreateAset({
      ...FORM_ASET_AWAL,
      kode_aset: '  INV-01 ',
      nama_aset: ' Proyektor Epson ',
      id_kategori: 'kat-1',
      tahun_perolehan: '2026',
      harga_perolehan: '4500000,50',
    });
    expect(createBody).toEqual({
      kode_aset: 'INV-01',
      nama_aset: 'Proyektor Epson',
      id_kategori: 'kat-1',
      tahun_perolehan: 2026,
      harga_perolehan: 4500000.5,
      kondisi: 'BAIK',
      status: 'AKTIF',
    });
    expect('id_ruangan' in createBody).toBe(false);

    const updateBody = keBodyUpdateAset({
      ...FORM_ASET_AWAL,
      kode_aset: 'INV-01',
      nama_aset: 'Proyektor',
      id_kategori: 'kat-1',
      id_ruangan: '',
      merk: ' ',
      tahun_perolehan: '',
      harga_perolehan: '',
      sumber_dana: '',
      kondisi: 'RUSAK_RINGAN',
      status: 'DIPERBAIKI',
      catatan: '',
    });
    expect(updateBody).toEqual({
      kode_aset: 'INV-01',
      nama_aset: 'Proyektor',
      id_kategori: 'kat-1',
      id_ruangan: null,
      merk: null,
      tahun_perolehan: null,
      harga_perolehan: null,
      sumber_dana: null,
      kondisi: 'RUSAK_RINGAN',
      status: 'DIPERBAIKI',
      catatan: null,
    });
  });

  it('memetakan Aset ke form termasuk nilai null menjadi string kosong', () => {
    expect(dariAsetKeForm(contohAset({ id_ruangan: null, ruangan: null, merk: null, tahun_perolehan: null, harga_perolehan: null, sumber_dana: null, catatan: null }))).toEqual({
      kode_aset: 'INV-LAB-001',
      nama_aset: 'Komputer Lab',
      id_kategori: 'kat-1',
      id_ruangan: '',
      merk: '',
      tahun_perolehan: '',
      harga_perolehan: '',
      sumber_dana: '',
      kondisi: 'BAIK',
      status: 'AKTIF',
      catatan: '',
    });
  });
});

describe('validasiFormPemeliharaan, builder, dan warna badge', () => {
  it('mewajibkan tanggal YYYY-MM-DD dan jenis_pemeliharaan serta memvalidasi biaya', () => {
    const galat = validasiFormPemeliharaan({
      tanggal: '28-11-2026',
      jenis_pemeliharaan: '   ',
      deskripsi: '',
      biaya: '100.123',
      id_penanggung_jawab: '',
    });
    expect(galat.map((g) => g.field)).toEqual(['tanggal', 'jenis_pemeliharaan', 'biaya']);
  });

  it('menyusun payload pemeliharaan dengan field opsional hanya bila terisi', () => {
    const body = keBodyCreatePemeliharaan({
      ...formPemeliharaanAwal('2026-11-28'),
      jenis_pemeliharaan: '  PERBAIKAN  ',
      deskripsi: ' Ganti RAM ',
      biaya: '350000',
      id_penanggung_jawab: 'staf-1',
    });
    expect(body).toEqual({
      tanggal: '2026-11-28',
      jenis_pemeliharaan: 'PERBAIKAN',
      deskripsi: 'Ganti RAM',
      biaya: 350000,
      id_penanggung_jawab: 'staf-1',
    });
  });

  it('menghitung total biaya pemeliharaan dan warna kondisi/status', () => {
    expect(totalBiayaPemeliharaan([{ biaya: 100000 }, { biaya: null }, { biaya: 250000 }])).toBe(350000);
    expect(warnaKondisiAset('BAIK')).toBe('success');
    expect(warnaKondisiAset('RUSAK_RINGAN')).toBe('warning');
    expect(warnaKondisiAset('RUSAK_BERAT')).toBe('danger');
    expect(warnaStatusAset('AKTIF')).toBe('success');
    expect(warnaStatusAset('DIPINJAM')).toBe('info');
    expect(warnaStatusAset('DIPERBAIKI')).toBe('warning');
  });
});
