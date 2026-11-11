import type { SiswaDetail } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { bodyBuatSiswa, bodySimpanOrtu, bodyUbahSiswa, dariDetail, keHubungan } from './payload';

// Field yang diterima DTO backend (`siswa.dto.ts`). Field lain ditolak 400 karena `forbidNonWhitelisted`.
const CREATE_DTO = ['nisn', 'nis', 'nama_lengkap', 'nama_panggilan', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin', 'agama', 'alamat', 'kode_wilayah', 'no_hp', 'email', 'tahun_masuk', 'atribut_spesifik'];
const UPDATE_DTO = CREATE_DTO.filter((f) => f !== 'nisn');

const FORM = {
  nisn: '3100000001', nis: '2401', nama_lengkap: ' Budi Santoso ', tempat_lahir: 'Medan', tanggal_lahir: '2012-03-04',
  jenis_kelamin: 'L', agama: 'ISLAM', alamat: '', no_hp: '081234567890', email: '', tahun_masuk: '2024', status_siswa: 'LULUS',
};

const DETAIL: SiswaDetail = {
  id: 'a', id_user: 'u', nisn: null, nis: '2401', nama_lengkap: 'Budi', nama_panggilan: null, tempat_lahir: null, tanggal_lahir: null,
  jenis_kelamin: 'P', agama: null, alamat: null, kode_wilayah: null, no_hp: null, email: null, status_siswa: 'AKTIF', tahun_masuk: null,
  atribut_spesifik: {}, created_at: '', updated_at: '', orang_tua: [],
};

describe('bodyBuatSiswa (BUG-002)', () => {
  it('hanya mengirim field CreateSiswaDto, tanpa status_siswa', () => {
    const b = bodyBuatSiswa(FORM);
    expect(Object.keys(b).every((k) => CREATE_DTO.includes(k))).toBe(true);
    expect(b).not.toHaveProperty('status_siswa');
  });

  it('mengirim tahun_masuk sebagai string 4 digit dan merapikan spasi', () => {
    const b = bodyBuatSiswa(FORM);
    expect(b.tahun_masuk).toBe('2024');
    expect(b.nama_lengkap).toBe('Budi Santoso');
    expect(b.alamat).toBeUndefined();
  });
});

describe('bodyUbahSiswa (BUG-002)', () => {
  it('tidak mengirim nisn maupun status_siswa', () => {
    const b = bodyUbahSiswa(FORM);
    expect(Object.keys(b).every((k) => UPDATE_DTO.includes(k))).toBe(true);
    expect(b).not.toHaveProperty('nisn');
    expect(b).not.toHaveProperty('status_siswa');
  });
});

describe('dariDetail (BUG-002)', () => {
  it('kolom null menjadi string kosong, bukan "null"', () => {
    const n = dariDetail(DETAIL);
    expect(Object.values(n)).not.toContain('null');
    expect(n).toMatchObject({ nisn: '', tempat_lahir: '', tanggal_lahir: '', agama: '', tahun_masuk: '' });
  });
});

describe('orang tua siswa (BUG-001)', () => {
  it('keHubungan hanya menerima AYAH, IBU, WALI', () => {
    expect(keHubungan('IBU')).toBe('IBU');
    expect(keHubungan('KAKEK')).toBeNull();
    expect(keHubungan(null)).toBeNull();
  });

  it('bodySimpanOrtu hanya mengirim field SiswaOrtuItemDto', () => {
    const b = bodySimpanOrtu([{ id_orang_tua: 'o1', nama_lengkap: 'Siti', hubungan: 'IBU', is_wali_utama: true }]);
    expect(b).toEqual([{ id_orang_tua: 'o1', hubungan: 'IBU', is_wali_utama: true }]);
  });
});
