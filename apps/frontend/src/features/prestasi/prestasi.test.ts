import type { PrestasiSiswaItem } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  bolehHapusPrestasi,
  bolehTulisPrestasi,
  dariItemKeForm,
  formAwal,
  keBodyBuatPrestasi,
  keBodyUbahPrestasi,
  labelSemesterPrestasi,
  labelSiswaPrestasi,
  validasiPrestasi,
  type FormPrestasiNilai,
} from './prestasi';

const item = (o: Partial<PrestasiSiswaItem> = {}): PrestasiSiswaItem => ({
  id: 'p-1',
  id_siswa: 'sw-1',
  nama_siswa: 'Budi',
  nis: '1001',
  nisn: '1234567890',
  id_semester: 'sm-1',
  nama_semester: 'Semester Ganjil',
  tahun_ajaran: '2026/2027',
  jenis: 'AKADEMIK',
  nama: 'Juara 1 OSN Matematika',
  tingkat: 'KABUPATEN',
  keterangan: null,
  created_at: '2026-11-20T01:00:00.000Z',
  updated_at: '2026-11-20T01:00:00.000Z',
  ...o,
});

const form = (o: Partial<FormPrestasiNilai> = {}): FormPrestasiNilai => ({
  ...formAwal('sm-1'),
  id_siswa: 'sw-1',
  nama: 'Juara 1 OSN',
  ...o,
});

describe('validasiPrestasi', () => {
  it('lolos untuk isian yang benar', () => {
    expect(validasiPrestasi(form(), 'tambah')).toEqual([]);
  });

  it('tambah: siswa dan semester wajib; ubah: siswa tidak diperiksa', () => {
    expect(validasiPrestasi(form({ id_siswa: '', id_semester: '' }), 'tambah').map((g) => g.field)).toEqual(['id_siswa', 'id_semester']);
    expect(validasiPrestasi(form({ id_siswa: '' }), 'ubah')).toEqual([]);
  });

  it('nama minimal 2 dan maksimal 200 karakter (spasi tidak dihitung)', () => {
    expect(validasiPrestasi(form({ nama: ' a ' }), 'tambah')[0]?.field).toBe('nama');
    expect(validasiPrestasi(form({ nama: 'a'.repeat(201) }), 'tambah')[0]?.field).toBe('nama');
    expect(validasiPrestasi(form({ nama: 'ab' }), 'tambah')).toEqual([]);
  });

  it('keterangan maksimal 1000 karakter', () => {
    expect(validasiPrestasi(form({ keterangan: 'k'.repeat(1001) }), 'tambah')[0]?.field).toBe('keterangan');
  });
});

describe('keBodyBuatPrestasi / keBodyUbahPrestasi', () => {
  it('buat: memangkas spasi dan tidak mengirim keterangan kosong', () => {
    const b = keBodyBuatPrestasi(form({ nama: '  Juara 1  ', keterangan: '   ' }));
    expect(b).toEqual({ id_siswa: 'sw-1', id_semester: 'sm-1', jenis: 'NON_AKADEMIK', nama: 'Juara 1', tingkat: 'SEKOLAH' });
    expect('keterangan' in b).toBe(false);
  });

  it('buat: menyertakan keterangan yang terisi', () => {
    expect(keBodyBuatPrestasi(form({ keterangan: ' Tingkat kabupaten ' })).keterangan).toBe('Tingkat kabupaten');
  });

  it('ubah: tanpa id_siswa, keterangan dikosongkan dikirim null', () => {
    const b = keBodyUbahPrestasi(form({ keterangan: '' }));
    expect(b).toEqual({ id_semester: 'sm-1', jenis: 'NON_AKADEMIK', nama: 'Juara 1 OSN', tingkat: 'SEKOLAH', keterangan: null });
    expect('id_siswa' in b).toBe(false);
  });
});

describe('dariItemKeForm dan label', () => {
  it('menyalin item ke form; keterangan null menjadi string kosong', () => {
    expect(dariItemKeForm(item())).toMatchObject({ id_siswa: 'sw-1', id_semester: 'sm-1', jenis: 'AKADEMIK', tingkat: 'KABUPATEN', keterangan: '' });
  });

  it('labelSemesterPrestasi dan labelSiswaPrestasi', () => {
    expect(labelSemesterPrestasi(item())).toBe('Semester Ganjil 2026/2027');
    expect(labelSiswaPrestasi(item())).toBe('Budi (1001)');
    expect(labelSiswaPrestasi(item({ nis: null }))).toBe('Budi');
  });
});

describe('izin', () => {
  it('tulis: AJ, TU, wali kelas, Guru BK; guru biasa dan KS hanya baca', () => {
    for (const r of ['ADMIN_JENJANG', 'STAF_TU', 'WALI_KELAS', 'GURU_BK'] as const) expect(bolehTulisPrestasi([r])).toBe(true);
    for (const r of ['GURU', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH'] as const) expect(bolehTulisPrestasi([r])).toBe(false);
  });

  it('hapus: hanya AJ dan TU', () => {
    expect(bolehHapusPrestasi(['STAF_TU'])).toBe(true);
    expect(bolehHapusPrestasi(['ADMIN_JENJANG'])).toBe(true);
    expect(bolehHapusPrestasi(['WALI_KELAS', 'GURU_BK'])).toBe(false);
  });
});
