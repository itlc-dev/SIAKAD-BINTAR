import type { OrangTua } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { bodyOrangTua, dariOrangTua, periksaOrangTua } from './payload';

// Field `CreateOrangTuaDto`/`UpdateOrangTuaDto`. `nik` ditolak 400 (`forbidNonWhitelisted`, NIK di F3-10).
const DTO = ['nama_lengkap', 'hubungan', 'pekerjaan', 'pendidikan_terakhir', 'no_hp', 'email', 'alamat', 'penghasilan_bulanan'];
const FORM = { nama_lengkap: ' Siti ', hubungan: 'IBU', nik: '3201123456789012', pekerjaan: '', no_hp: '081234567890', email: '', alamat: '', penghasilan_bulanan: '3000000' };

describe('bodyOrangTua (BUG-008)', () => {
  it('tidak mengirim NIK walaupun ada di nilai form, dan hanya field DTO', () => {
    const b = bodyOrangTua(FORM);
    expect(b).not.toHaveProperty('nik');
    expect(Object.keys(b).every((k) => DTO.includes(k))).toBe(true);
  });

  it('merapikan spasi, menghilangkan field kosong, dan mengirim penghasilan sebagai angka', () => {
    const b = bodyOrangTua(FORM);
    expect(b.nama_lengkap).toBe('Siti');
    expect(b.pekerjaan).toBeUndefined();
    expect(b.penghasilan_bulanan).toBe(3_000_000);
  });
});

describe('bodyOrangTua mode ubah (BUG-036)', () => {
  it('kolom opsional yang dikosongkan dikirim null supaya terhapus, bukan dibuang', () => {
    const b = bodyOrangTua({ ...FORM, hubungan: '', alamat: '', pekerjaan: ' ', penghasilan_bulanan: '' }, 'ubah');
    expect(b).toMatchObject({ hubungan: null, alamat: null, pekerjaan: null, email: null, penghasilan_bulanan: null });
    expect(b.nama_lengkap).toBe('Siti');
    expect(b.no_hp).toBe('081234567890');
  });

  it('mode tambah tetap membuang kolom kosong', () => {
    const b = bodyOrangTua({ ...FORM, alamat: '' }, 'tambah');
    expect(b.alamat).toBeUndefined();
  });
});

describe('dariOrangTua', () => {
  it('kolom null menjadi string kosong, bukan "null"', () => {
    const o: OrangTua = { id: 'a', id_user: null, nama_lengkap: 'Siti', hubungan: null, pekerjaan: null, pendidikan_terakhir: null, no_hp: null, email: null, alamat: null, penghasilan_bulanan: null, created_at: '', updated_at: '' };
    expect(Object.values(dariOrangTua(o))).not.toContain('null');
    expect(dariOrangTua(o)).toMatchObject({ hubungan: '', no_hp: '', penghasilan_bulanan: '' });
  });
});

describe('periksaOrangTua', () => {
  it('No HP kosong boleh (nullable di kontrak), format DTO diterima', () => {
    expect(periksaOrangTua({ ...FORM, no_hp: '' })).toEqual([]);
    expect(periksaOrangTua({ ...FORM, no_hp: '021-5551234' })).toEqual([]);
  });
  it('menolak No HP berhuruf, email salah, dan penghasilan pecahan atau negatif', () => {
    expect(periksaOrangTua({ ...FORM, no_hp: 'abc12345' }).map((g) => g.field)).toEqual(['no_hp']);
    // BUG-038: tanpa satu digit pun tidak sah.
    expect(periksaOrangTua({ ...FORM, no_hp: '------' }).map((g) => g.field)).toEqual(['no_hp']);
    expect(periksaOrangTua({ ...FORM, no_hp: '++++++' }).map((g) => g.field)).toEqual(['no_hp']);
    expect(periksaOrangTua({ ...FORM, email: 'x' }).map((g) => g.field)).toEqual(['email']);
    expect(periksaOrangTua({ ...FORM, penghasilan_bulanan: '1500,5' }).map((g) => g.field)).toEqual(['penghasilan_bulanan']);
    expect(periksaOrangTua({ ...FORM, penghasilan_bulanan: '-1' }).map((g) => g.field)).toEqual(['penghasilan_bulanan']);
  });
});
