import type { PengumumanItem } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  dariItemKeForm,
  formAwal,
  isoKeTanggalLokal,
  keBodyBuat,
  labelCakupan,
  sudahKedaluwarsa,
  tanggalKeIsoAkhirHari,
  validasiForm,
  type FormPengumumanNilai,
} from './pengumuman';

const item = (o: Partial<PengumumanItem> = {}): PengumumanItem => ({
  id: 'p-1',
  judul: 'Libur Semester',
  isi: 'Libur dimulai 20 Desember.',
  kategori: 'AKADEMIK',
  target_peran: 'SEMUA',
  kode_jenjang: 'SMA',
  id_rombel: null,
  nama_rombel: null,
  disematkan: true,
  status: 'TERBIT',
  dipublikasikan_pada: '2026-11-20T01:00:00.000Z',
  kedaluwarsa_pada: null,
  dibuat_oleh: 'u-1',
  nama_pembuat: 'Admin SMA',
  created_at: '2026-11-20T01:00:00.000Z',
  updated_at: '2026-11-20T01:00:00.000Z',
  ...o,
});

const form = (o: Partial<FormPengumumanNilai> = {}): FormPengumumanNilai => ({
  ...formAwal('SMA'),
  judul: 'Libur Semester',
  isi: 'Libur dimulai 20 Desember.',
  ...o,
});

describe('validasiForm', () => {
  it('lolos untuk isian yang benar', () => {
    expect(validasiForm(form())).toEqual([]);
  });

  it('menolak judul dan isi yang terlalu pendek (spasi tidak dihitung)', () => {
    const galat = validasiForm(form({ judul: '  ab  ', isi: ' x ' }));
    expect(galat.map((g) => g.field)).toEqual(['judul', 'isi']);
  });

  it('menolak judul 201 karakter dan isi 10001 karakter', () => {
    const galat = validasiForm(form({ judul: 'a'.repeat(201), isi: 'b'.repeat(10001) }));
    expect(galat.map((g) => g.field)).toEqual(['judul', 'isi']);
  });

  it('menolak tanggal kedaluwarsa yang bukan YYYY-MM-DD', () => {
    expect(validasiForm(form({ kedaluwarsa: '20-12-2026' }))[0]?.field).toBe('kedaluwarsa_pada');
  });
});

describe('keBodyBuat', () => {
  it('memangkas spasi, mengubah jenjang kosong menjadi null (seluruh yayasan), dan tanggal kosong menjadi null', () => {
    const body = keBodyBuat(form({ judul: '  Judul  ', isi: ' Isi pengumuman ', kode_jenjang: '' }));
    expect(body.judul).toBe('Judul');
    expect(body.isi).toBe('Isi pengumuman');
    expect(body.kode_jenjang).toBeNull();
    expect(body.kedaluwarsa_pada).toBeNull();
  });

  it('mengirim kedaluwarsa sebagai akhir hari WIB', () => {
    expect(keBodyBuat(form({ kedaluwarsa: '2026-12-31' })).kedaluwarsa_pada).toBe('2026-12-31T23:59:59+07:00');
  });
});

describe('tanggal kedaluwarsa', () => {
  it('tanggalKeIsoAkhirHari menolak format lain', () => {
    expect(tanggalKeIsoAkhirHari('')).toBeNull();
    expect(tanggalKeIsoAkhirHari('31/12/2026')).toBeNull();
  });

  it('isoKeTanggalLokal kosong untuk null dan teks tidak valid', () => {
    expect(isoKeTanggalLokal(null)).toBe('');
    expect(isoKeTanggalLokal('bukan-tanggal')).toBe('');
  });

  it('isoKeTanggalLokal memakai tanggal lokal browser (tengah hari aman di zona waktu mana pun)', () => {
    const iso = new Date(2026, 11, 31, 12, 0, 0).toISOString();
    expect(isoKeTanggalLokal(iso)).toBe('2026-12-31');
    expect(dariItemKeForm(item({ kedaluwarsa_pada: iso })).kedaluwarsa).toBe('2026-12-31');
  });
});

describe('sudahKedaluwarsa', () => {
  const sekarang = new Date('2026-12-01T00:00:00.000Z');
  it('false tanpa tanggal kedaluwarsa', () => {
    expect(sudahKedaluwarsa({ kedaluwarsa_pada: null }, sekarang)).toBe(false);
  });
  it('true bila tanggal sudah lewat, false bila belum', () => {
    expect(sudahKedaluwarsa({ kedaluwarsa_pada: '2026-11-30T16:59:59.000Z' }, sekarang)).toBe(true);
    expect(sudahKedaluwarsa({ kedaluwarsa_pada: '2026-12-31T16:59:59.000Z' }, sekarang)).toBe(false);
  });
});

describe('labelCakupan', () => {
  it('seluruh yayasan, jenjang, dan jenjang + rombel', () => {
    expect(labelCakupan({ kode_jenjang: null, nama_rombel: null })).toBe('Seluruh yayasan');
    expect(labelCakupan({ kode_jenjang: 'SMA', nama_rombel: null })).toBe('SMA');
    expect(labelCakupan({ kode_jenjang: 'SMA', nama_rombel: 'X-1' })).toBe('SMA · X-1');
  });
});

describe('dariItemKeForm', () => {
  it('menyalin item ke isian form, jenjang null menjadi kosong', () => {
    const f = dariItemKeForm(item({ kode_jenjang: null, disematkan: false, status: 'DRAFT' }));
    expect(f).toMatchObject({ kode_jenjang: '', disematkan: false, status: 'DRAFT', kedaluwarsa: '' });
  });
});
