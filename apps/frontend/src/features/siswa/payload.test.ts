import { cocokKonfirmasiHapusSiswa, STATUS_SISWA_LIST, type SiswaDetail } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { labelStatusSiswa } from './components/SiswaStatusHapusModal';
import { bodyBuatSiswa, bodySimpanOrtu, bodyUbahSiswa, dariDetail, keHubungan, periksaSiswa } from './payload';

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

describe('field opsional dan No HP (BUG-017)', () => {
  const KOSONG = { ...FORM, tempat_lahir: '', agama: '', tahun_masuk: '' };

  it('tambah: tempat lahir, agama, tahun masuk kosong dihilangkan dari body (bukan string kosong)', () => {
    const b = bodyBuatSiswa(KOSONG);
    expect(b.tempat_lahir).toBeUndefined();
    expect(b.agama).toBeUndefined();
    expect(b.tahun_masuk).toBeUndefined();
  });

  it('ubah: kolom opsional yang dikosongkan dikirim null supaya terhapus, bukan dibuang (BUG-036)', () => {
    const b = bodyUbahSiswa({ ...KOSONG, alamat: '  ', email: '', no_hp: '' });
    expect(b).toMatchObject({ tempat_lahir: null, agama: null, tahun_masuk: null, alamat: null, email: null, no_hp: null });
    expect(b.nama_lengkap).toBe('Budi Santoso');
    expect(b.nis).toBe('2401');
  });

  it('siswa hasil impor tanpa field opsional lolos validasi klien', () => {
    expect(periksaSiswa(KOSONG, '2026-11-13')).toEqual([]);
  });

  it('No HP rumah dan format yang sama dengan DTO diterima', () => {
    for (const hp of ['021-5551234', '+62 812 3456 7890', '081234567890']) {
      expect(periksaSiswa({ ...FORM, no_hp: hp }, '2026-11-13')).toEqual([]);
    }
  });

  it('No HP dengan huruf atau di luar 6-20 karakter ditolak', () => {
    for (const hp of ['08123abc', '12345', '0'.repeat(21), '------', '++++++', '+ - + - + -']) {
      expect(periksaSiswa({ ...FORM, no_hp: hp }, '2026-11-13').map((g) => g.field)).toEqual(['no_hp']);
    }
  });

  it('tahun masuk tidak boleh melebihi tahun sekarang dan tidak di bawah 1990 (BUG-030)', () => {
    expect(periksaSiswa({ ...FORM, tahun_masuk: '2026' }, '2026-11-13')).toEqual([]);
    expect(periksaSiswa({ ...FORM, tahun_masuk: '2027' }, '2026-11-13').map((g) => g.field)).toEqual(['tahun_masuk']);
    expect(periksaSiswa({ ...FORM, tahun_masuk: '2099' }, '2026-11-13').map((g) => g.field)).toEqual(['tahun_masuk']);
    expect(periksaSiswa({ ...FORM, tahun_masuk: '1989' }, '2026-11-13').map((g) => g.field)).toEqual(['tahun_masuk']);
  });

  it('tanggal lahir masa depan dan tahun masuk bukan 4 digit ditolak', () => {
    const galat = periksaSiswa({ ...FORM, tanggal_lahir: '2030-01-01', tahun_masuk: '24' }, '2026-11-13').map((g) => g.field);
    expect(galat).toEqual(['tanggal_lahir', 'tahun_masuk']);
  });

  it('validasi usia sekolah per jenjang dan tahun masuk sebelum tahun lahir (BUG-076 / K-07)', () => {
    // SD (5,5–12 th pada 1 Juli tahun masuk)
    expect(periksaSiswa({ ...FORM, tanggal_lahir: '2019-05-01', tahun_masuk: '2026' }, '2026-11-23', 'SD')).toEqual([]);
    expect(periksaSiswa({ ...FORM, tanggal_lahir: '2026-11-21', tahun_masuk: '2026' }, '2026-11-23', 'SD').map((g) => g.field)).toEqual(['tanggal_lahir']);
    expect(periksaSiswa({ ...FORM, tanggal_lahir: '1900-01-01', tahun_masuk: '2026' }, '2026-11-23', 'SD').map((g) => g.field)).toEqual(['tanggal_lahir']);
    expect(periksaSiswa({ ...FORM, tanggal_lahir: '2020-01-01', tahun_masuk: '1995' }, '2026-11-23', 'SD').map((g) => g.field)).toEqual(['tanggal_lahir']);
    // SMP (11–15 th) dan SMA (14–21 th)
    expect(periksaSiswa({ ...FORM, tanggal_lahir: '2012-03-04', tahun_masuk: '2024' }, '2026-11-23', 'SMP')).toEqual([]);
    expect(periksaSiswa({ ...FORM, tanggal_lahir: '2016-01-01', tahun_masuk: '2026' }, '2026-11-23', 'SMP').map((g) => g.field)).toEqual(['tanggal_lahir']);
    expect(periksaSiswa({ ...FORM, tanggal_lahir: '2010-03-04', tahun_masuk: '2026' }, '2026-11-23', 'SMA')).toEqual([]);
    expect(periksaSiswa({ ...FORM, tanggal_lahir: '2013-01-01', tahun_masuk: '2026' }, '2026-11-23', 'SMKTR').map((g) => g.field)).toEqual(['tanggal_lahir']);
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
    expect(b).toEqual([{ id_orang_tua: 'o1', is_wali_utama: true }]); // tanpa hubungan sejak BUG-034
  });
});

describe('orang tua di detail siswa (BUG-034)', () => {
  it('bodySimpanOrtu tidak mengirim hubungan', async () => {
    const { bodySimpanOrtu } = await import('./payload');
    expect(bodySimpanOrtu([{ id_orang_tua: 'a', nama_lengkap: 'X', hubungan: 'AYAH', is_wali_utama: true }])).toEqual([{ id_orang_tua: 'a', is_wali_utama: true }]);
  });
  it('hubunganGanda mendeteksi dua AYAH atau dua IBU; WALI boleh lebih dari satu', async () => {
    const { hubunganGanda } = await import('./payload');
    expect(hubunganGanda([{ hubungan: 'AYAH' }, { hubungan: 'AYAH' }])).toBe('AYAH');
    expect(hubunganGanda([{ hubungan: 'IBU' }, { hubungan: 'AYAH' }, { hubungan: 'IBU' }])).toBe('IBU');
    expect(hubunganGanda([{ hubungan: 'WALI' }, { hubungan: 'WALI' }, { hubungan: null }])).toBeNull();
  });
});

describe('status siswa dan konfirmasi ganda hapus', () => {
  it('STATUS_SISWA_LIST mencakup AKTIF, LULUS, PINDAH, KELUAR, dan DIKELUARKAN', () => {
    expect(STATUS_SISWA_LIST).toEqual(['AKTIF', 'LULUS', 'PINDAH', 'KELUAR', 'DIKELUARKAN']);
    expect(labelStatusSiswa('DIKELUARKAN')).toBe('Dikeluarkan');
  });

  it('cocokKonfirmasiHapusSiswa menerima NISN persis atau nama lengkap (case-insensitive) dan menolak selainnya', () => {
    const s = { nisn: '0012345678', nama_lengkap: 'Budi Santoso' };
    expect(cocokKonfirmasiHapusSiswa('0012345678', s)).toBe(true);
    expect(cocokKonfirmasiHapusSiswa('  budi santoso ', s)).toBe(true);
    expect(cocokKonfirmasiHapusSiswa('Budi', s)).toBe(false);
    expect(cocokKonfirmasiHapusSiswa('', s)).toBe(false);
    expect(cocokKonfirmasiHapusSiswa('0012345679', s)).toBe(false);
    expect(cocokKonfirmasiHapusSiswa('Budi Santoso', { nisn: null, nama_lengkap: 'Budi Santoso' })).toBe(true);
  });
});
