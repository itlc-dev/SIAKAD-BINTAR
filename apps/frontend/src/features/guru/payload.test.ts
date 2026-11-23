import type { Guru } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { STATUS_KEPEGAWAIAN } from '../master/tipe';
import { bodyGuru, bodyStaf, bolehKelolaStaf, dariGuru, peranStafDiizinkan, periksaAkunBaru, teksFaseGuru } from './payload';

// Field yang diterima DTO backend (`guru.dto.ts`, `staf.dto.ts`). Field lain ditolak 400 karena `forbidNonWhitelisted`.
const PROFIL = ['nip', 'jabatan', 'status_kepegawaian', 'no_hp'];
const GURU_BUAT = [...PROFIL, 'username', 'email', 'password', 'nama_lengkap', 'nuptk', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin', 'agama', 'pendidikan_terakhir'];
const GURU_UBAH = [...PROFIL, 'nama_lengkap', 'email', 'nuptk', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin', 'agama', 'pendidikan_terakhir', 'is_active'];
const STAF_BUAT = [...PROFIL, 'username', 'email', 'password', 'nama_lengkap', 'role', 'bagian'];
const STAF_UBAH = [...PROFIL, 'nama_lengkap', 'email', 'role', 'bagian', 'is_active'];

const FORM = {
  nama_lengkap: ' Budi Hartono ', username: 'budi.h', email: '', password: 'rahasia123', nip: '', nuptk: '1234', jabatan: 'Guru Mapel',
  status_kepegawaian: 'GTY', no_hp: '081234567890', role: 'KASIR', bagian: 'Keuangan', is_active: false,
};

const keys = (o: object) => Object.keys(o).filter((k) => (o as Record<string, unknown>)[k] !== undefined);

describe('bodyGuru (BUG-005)', () => {
  it('tambah: hanya field CreateGuruDto, ada password, tanpa is_active', () => {
    const b = bodyGuru(FORM, 'tambah');
    expect(keys(b).every((k) => GURU_BUAT.includes(k))).toBe(true);
    expect(b).not.toHaveProperty('is_active');
    expect(b.password).toBe('rahasia123');
    expect(b.nama_lengkap).toBe('Budi Hartono');
  });

  it('ubah: hanya field UpdateGuruDto, tanpa username dan password', () => {
    const b = bodyGuru(FORM, 'ubah');
    expect(keys(b).every((k) => GURU_UBAH.includes(k))).toBe(true);
    expect(b).not.toHaveProperty('password');
    expect(b).not.toHaveProperty('username');
    expect(b.is_active).toBe(false);
  });

  it('sandi tidak di-trim', () => {
    expect(bodyGuru({ ...FORM, password: ' sandi panjang ' }, 'tambah').password).toBe(' sandi panjang ');
  });
});

describe('bodyStaf (BUG-005)', () => {
  it('tambah: hanya field CreateStafDto, ada password dan role, tanpa is_active', () => {
    const b = bodyStaf(FORM, 'tambah');
    expect(keys(b).every((k) => STAF_BUAT.includes(k))).toBe(true);
    expect(b).not.toHaveProperty('is_active');
    expect(b.role).toBe('KASIR');
  });

  it('ubah: hanya field UpdateStafDto', () => {
    const b = bodyStaf(FORM, 'ubah');
    expect(keys(b).every((k) => STAF_UBAH.includes(k))).toBe(true);
    expect(b).not.toHaveProperty('password');
  });

  it('role kosong tidak dikirim (backend memakai STAF_TU)', () => {
    expect(bodyStaf({ ...FORM, role: '' }, 'tambah').role).toBeUndefined();
  });
});

describe('periksaAkunBaru (BUG-005)', () => {
  it('lolos dengan username atau email, dan sandi 8-72 karakter', () => {
    expect(periksaAkunBaru(FORM, 'tambah')).toEqual([]);
    expect(periksaAkunBaru({ ...FORM, username: '', email: 'budi@contoh.test' }, 'tambah')).toEqual([]);
  });

  it('menolak bila username dan email sama-sama kosong', () => {
    expect(periksaAkunBaru({ ...FORM, username: '', email: '' }, 'tambah').map((g) => g.field)).toEqual(['username']);
  });

  it('menolak username berpola salah, email salah, dan sandi pendek', () => {
    expect(periksaAkunBaru({ ...FORM, username: 'Budi H' }, 'tambah').map((g) => g.field)).toEqual(['username']);
    expect(periksaAkunBaru({ ...FORM, email: 'bukan-email' }, 'tambah').map((g) => g.field)).toEqual(['email']);
    expect(periksaAkunBaru({ ...FORM, password: '1234567' }, 'tambah').map((g) => g.field)).toEqual(['password']);
  });

  it('mode ubah tidak memeriksa akun', () => {
    expect(periksaAkunBaru({ ...FORM, username: '', email: '', password: '' }, 'ubah')).toEqual([]);
  });
});

describe('dariGuru', () => {
  it('kolom null menjadi string kosong, bukan "null"', () => {
    const g = { id: 'a', id_user: 'u', username: null, nip: null, nuptk: null, nama_lengkap: 'Budi', tempat_lahir: null, tanggal_lahir: null,
      jenis_kelamin: null, agama: null, pendidikan_terakhir: null, jabatan: null, status_kepegawaian: null, no_hp: null, email: null,
      fase: [], is_active: true, created_at: '', updated_at: '' } satisfies Guru;
    expect(Object.values(dariGuru(g))).not.toContain('null');
    expect(dariGuru(g).status_kepegawaian).toBe('');
  });
});

describe('mode ubah mengirim null untuk kolom yang dikosongkan (BUG-036)', () => {
  const KOSONG = { ...FORM, email: '', nip: '', nuptk: '', jabatan: ' ', status_kepegawaian: '', no_hp: '', bagian: '' };
  it('guru', () => {
    expect(bodyGuru(KOSONG, 'ubah')).toMatchObject({ email: null, nip: null, nuptk: null, jabatan: null, status_kepegawaian: null, no_hp: null });
  });
  it('staf (role kosong tetap tidak dikirim)', () => {
    const b = bodyStaf({ ...KOSONG, role: '' }, 'ubah');
    expect(b).toMatchObject({ email: null, nip: null, jabatan: null, bagian: null, status_kepegawaian: null, no_hp: null });
    expect(b.role).toBeUndefined();
  });
  it('mode tambah tetap membuang kolom kosong', () => {
    expect(bodyGuru(KOSONG, 'tambah').nip).toBeUndefined();
  });
});

describe('No HP pegawai minimal 6 digit (BUG-038)', () => {
  it.each(['------', 'abc123', '12345'])('%s ditolak di mode tambah dan ubah', (hp) => {
    expect(periksaAkunBaru({ ...FORM, no_hp: hp }, 'ubah').map((g) => g.field)).toEqual(['no_hp']);
    expect(periksaAkunBaru({ ...FORM, no_hp: hp }, 'tambah').map((g) => g.field)).toContain('no_hp');
  });
});

describe('bolehKelolaStaf & peranStafDiizinkan (BUG-102, BUG-074 / K-05) dan STATUS_KEPEGAWAIAN (BUG-103)', () => {
  it('AJ/TU hanya STAF_TU; BENDAHARA hanya KASIR; SUPER_ADMIN semua', () => {
    const tu = peranStafDiizinkan({ superAdmin: false, bendahara: false, adminAtauTu: true });
    const bend = peranStafDiizinkan({ superAdmin: false, bendahara: true, adminAtauTu: false });
    const superA = peranStafDiizinkan({ superAdmin: true, bendahara: false, adminAtauTu: false });
    const ganda = peranStafDiizinkan({ superAdmin: false, bendahara: true, adminAtauTu: true });

    expect(tu).toEqual(['STAF_TU']);
    expect(bend).toEqual(['KASIR']);
    expect(superA).toEqual(['STAF_TU', 'KASIR', 'BENDAHARA']);
    expect(ganda).toEqual(['STAF_TU', 'KASIR']);

    expect(bolehKelolaStaf(tu, 'STAF_TU')).toBe(true);
    expect(bolehKelolaStaf(tu, null)).toBe(true);
    expect(bolehKelolaStaf(tu, 'KASIR')).toBe(false);
    expect(bolehKelolaStaf(tu, 'BENDAHARA')).toBe(false);

    expect(bolehKelolaStaf(bend, 'KASIR')).toBe(true);
    expect(bolehKelolaStaf(bend, null)).toBe(true);
    expect(bolehKelolaStaf(bend, 'STAF_TU')).toBe(false);
    expect(bolehKelolaStaf(bend, 'BENDAHARA')).toBe(false);

    expect(bolehKelolaStaf(superA, 'KASIR')).toBe(true);
    expect(bolehKelolaStaf(superA, 'BENDAHARA')).toBe(true);
  });

  it('pilihan status kepegawaian tidak memuat PNS dan PPPK', () => {
    expect(STATUS_KEPEGAWAIAN).not.toContain('PNS');
    expect(STATUS_KEPEGAWAIAN).not.toContain('PPPK');
    expect(STATUS_KEPEGAWAIAN).toEqual(['GTY', 'GTT', 'HONORER']);
  });
});

describe('fase guru otomatis (PRM-19)', () => {
  it('teks fase: daftar fase atau petunjuk; fase tidak ikut payload', () => {
    expect(teksFaseGuru(['C', 'D'])).toBe('C, D');
    expect(teksFaseGuru([])).toBe('Otomatis setelah ada pengampu');
    expect(teksFaseGuru(undefined)).toBe('Otomatis setelah ada pengampu');
    expect(Object.keys(bodyGuru({ ...FORM, fase: 'C, D' }, 'ubah'))).not.toContain('fase');
    expect(Object.keys(bodyGuru({ ...FORM, fase: 'C, D' }, 'tambah'))).not.toContain('fase');
  });
});
