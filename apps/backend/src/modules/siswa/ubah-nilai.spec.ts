import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { emailUbah } from './ubah-nilai';
import { UpdateOrangTuaDto, UpdateSiswaDto } from './siswa.dto';

const galat = async <T extends object>(kelas: new () => T, badan: object) =>
  (await validate(plainToInstance(kelas, badan))).map((e) => e.property);

describe('emailUbah (BUG-036)', () => {
  it('undefined tidak berubah, null mengosongkan, teks jadi huruf kecil', () => {
    expect(emailUbah(undefined)).toBeUndefined();
    expect(emailUbah(null)).toBeNull();
    expect(emailUbah('Budi@Contoh.ID')).toBe('budi@contoh.id');
  });
});

describe('PATCH: kolom wajib tidak boleh null, kolom opsional boleh null (BUG-037, BUG-036)', () => {
  it('siswa: nis, nama_lengkap, tanggal_lahir, jenis_kelamin null ditolak', async () => {
    for (const f of ['nis', 'nama_lengkap', 'tanggal_lahir', 'jenis_kelamin']) {
      expect(await galat(UpdateSiswaDto, { [f]: null })).toContain(f);
    }
  });

  it('siswa: kolom opsional null (dikosongkan) lolos, field tak dikirim lolos', async () => {
    expect(await galat(UpdateSiswaDto, { tempat_lahir: null, agama: null, alamat: null, no_hp: null, email: null, tahun_masuk: null })).toEqual([]);
    expect(await galat(UpdateSiswaDto, {})).toEqual([]);
  });

  it('orang tua: nama_lengkap null ditolak; hubungan, pekerjaan, penghasilan null lolos', async () => {
    expect(await galat(UpdateOrangTuaDto, { nama_lengkap: null })).toContain('nama_lengkap');
    expect(await galat(UpdateOrangTuaDto, { hubungan: null, pekerjaan: null, no_hp: null, email: null, alamat: null, penghasilan_bulanan: null })).toEqual([]);
  });
});

describe('no_hp wajib memuat minimal 6 digit (BUG-038)', () => {
  it.each(['------', '++++++', '+ - + - + -', '12-34', '++62 1'])('%s ditolak', async (hp) => {
    expect(await galat(UpdateOrangTuaDto, { no_hp: hp })).toContain('no_hp');
  });
  it.each(['081234567890', '+62 812-3456-7890', '021-555-1234', '123456'])('%s diterima', async (hp) => {
    expect(await galat(UpdateOrangTuaDto, { no_hp: hp })).toEqual([]);
  });
});
