import { STATUS_PENDAFTARAN_LIST } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  aksiStatusPeriode,
  berkasWajibBelumAda,
  bolehFinalisasi,
  buatFormBerkas,
  FORM_DAFTAR_AWAL,
  FORM_PERIODE_AWAL,
  keBodyDaftar,
  keBodyPeriode,
  keBodySeleksi,
  kodeBerkas,
  labelKelengkapan,
  langkahDariGalat,
  MAKS_BYTE_BERKAS,
  masihDiproses,
  periksaBerkas,
  periodeMasihBerlaku,
  PESAN_LACAK,
  POLA_HP,
  sisaHari,
  validasiFinalisasi,
  validasiLacak,
  validasiLangkah,
  validasiPeriode,
  validasiSeleksi,
  validasiVerifikasiBerkas,
  type FormDaftarNilai,
  type FormPeriodeNilai,
} from './ppdb';

const HARI = '2026-11-29';

const langkah1 = (o: Partial<FormDaftarNilai> = {}): FormDaftarNilai => ({
  ...FORM_DAFTAR_AWAL,
  nama_lengkap: 'Siti Aminah',
  nik: '1271010101100001',
  tempat_lahir: 'Medan',
  tanggal_lahir: '2012-05-01',
  jenis_kelamin: 'P',
  agama: 'ISLAM',
  alamat: 'Jl. Merdeka 1',
  no_hp_ortu: '081234567890',
  ...o,
});

describe('periode', () => {
  it('periodeMasihBerlaku inklusif di kedua ujung', () => {
    const p = { tgl_buka: '2026-11-01', tgl_tutup: '2026-11-29' };
    expect(periodeMasihBerlaku(p, '2026-11-01')).toBe(true);
    expect(periodeMasihBerlaku(p, '2026-11-29')).toBe(true);
    expect(periodeMasihBerlaku(p, '2026-10-31')).toBe(false);
    expect(periodeMasihBerlaku(p, '2026-11-30')).toBe(false);
  });

  it('sisaHari: 0 pada hari terakhir, null bila lewat, lintas bulan dan tahun', () => {
    expect(sisaHari('2026-11-29', HARI)).toBe(0);
    expect(sisaHari('2026-12-05', HARI)).toBe(6);
    expect(sisaHari('2027-01-02', '2026-12-30')).toBe(3);
    expect(sisaHari('2026-11-28', HARI)).toBeNull();
  });

  it('aksiStatusPeriode mengikuti alur server', () => {
    expect(aksiStatusPeriode('DRAFT').map((a) => a.ke)).toEqual(['DIBUKA']);
    expect(aksiStatusPeriode('DIBUKA').map((a) => a.ke)).toEqual(['DITUTUP']);
    expect(aksiStatusPeriode('DITUTUP').map((a) => a.ke)).toEqual(['DIBUKA', 'SELESAI']);
    expect(aksiStatusPeriode('SELESAI')).toEqual([]);
  });

  it('kodeBerkas mengubah nama menjadi kode sah dan membatasi 30 karakter', () => {
    expect(kodeBerkas('Akta Lahir')).toBe('AKTA_LAHIR');
    expect(kodeBerkas('  Kartu-Keluarga (KK) ')).toBe('KARTU_KELUARGA_KK');
    expect(kodeBerkas('x'.repeat(50))).toHaveLength(30);
  });
});

describe('validasiPeriode dan keBodyPeriode', () => {
  const periode = (o: Partial<FormPeriodeNilai> = {}): FormPeriodeNilai => ({
    ...FORM_PERIODE_AWAL,
    tahun_ajaran: '2027/2028',
    nama_periode: 'Gelombang 1',
    tgl_buka: '2026-12-01',
    tgl_tutup: '2027-01-31',
    kuota: '120',
    ...o,
  });

  it('lolos untuk isian yang benar', () => {
    expect(validasiPeriode(periode())).toEqual([]);
  });

  it('menolak format, tanggal terbalik, dan kuota tidak sah', () => {
    expect(validasiPeriode(periode({ tahun_ajaran: '2027-2028' }))[0]?.field).toBe('tahun_ajaran');
    expect(validasiPeriode(periode({ tgl_tutup: '2026-11-30' }))[0]?.field).toBe('tgl_tutup');
    for (const kuota of ['', 'abc', '-1', '1.5', '100001']) {
      expect(validasiPeriode(periode({ kuota }))[0]?.field).toBe('kuota');
    }
    expect(validasiPeriode(periode({ kuota: '0' }))).toEqual([]);
  });

  it('menolak kode berkas ganda atau tidak sah dan nama kosong', () => {
    const ganda = validasiPeriode(periode({ persyaratan: [{ jenis_berkas: 'KK', nama: 'KK', wajib: true }, { jenis_berkas: 'KK', nama: 'KK 2', wajib: false }] }));
    expect(ganda.some((g) => g.message.includes('dipakai dua kali'))).toBe(true);
    expect(validasiPeriode(periode({ persyaratan: [{ jenis_berkas: 'kk', nama: 'KK', wajib: true }] }))[0]?.field).toBe('persyaratan');
    expect(validasiPeriode(periode({ persyaratan: [{ jenis_berkas: 'KK', nama: ' ', wajib: true }] }))[0]?.field).toBe('persyaratan');
  });

  it('keBodyPeriode mengubah kuota menjadi angka dan memangkas teks', () => {
    const b = keBodyPeriode(periode({ nama_periode: ' Gel 1 ', kuota: ' 90 ', persyaratan: [{ jenis_berkas: 'KK', nama: ' Kartu Keluarga ', wajib: true }] }));
    expect(b).toMatchObject({ nama_periode: 'Gel 1', kuota: 90, persyaratan: [{ jenis_berkas: 'KK', nama: 'Kartu Keluarga', wajib: true }] });
  });
});

describe('validasiLangkah', () => {
  it('langkah 1 lolos untuk isian benar, NISN boleh kosong', () => {
    expect(validasiLangkah(1, langkah1(), HARI)).toEqual([]);
    expect(validasiLangkah(1, langkah1({ nisn: '1234567890' }), HARI)).toEqual([]);
  });

  it('NIK harus 16 digit, NISN 10 digit bila diisi', () => {
    expect(validasiLangkah(1, langkah1({ nik: '12345' }), HARI)[0]?.field).toBe('nik');
    expect(validasiLangkah(1, langkah1({ nisn: '123' }), HARI)[0]?.field).toBe('nisn');
  });

  it('tanggal lahir wajib dan tidak boleh di masa depan', () => {
    expect(validasiLangkah(1, langkah1({ tanggal_lahir: '' }), HARI)[0]?.field).toBe('tanggal_lahir');
    expect(validasiLangkah(1, langkah1({ tanggal_lahir: '2026-11-30' }), HARI)[0]?.message).toContain('masa depan');
  });

  it('kolom wajib kosong dilaporkan satu per satu', () => {
    const g = validasiLangkah(1, { ...FORM_DAFTAR_AWAL }, HARI).map((e) => e.field);
    expect(g).toEqual(['nama_lengkap', 'nik', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin', 'agama', 'alamat']);
  });

  it('langkah 2: nomor HP orang tua wajib berformat Indonesia', () => {
    expect(validasiLangkah(2, langkah1({ no_hp_ortu: '081234567890' }), HARI)).toEqual([]);
    expect(validasiLangkah(2, langkah1({ no_hp_ortu: '+6281234567890' }), HARI)).toEqual([]);
    expect(validasiLangkah(2, langkah1({ no_hp_ortu: '12345' }), HARI)[0]?.field).toBe('no_hp_ortu');
    expect(POLA_HP.test('0712345678')).toBe(false);
  });
});

describe('langkahDariGalat', () => {
  it('mengarahkan ke langkah terkecil yang memuat field, atau 3 untuk galat lain', () => {
    expect(langkahDariGalat([{ field: 'no_hp_ortu', message: 'x' }, { field: 'nik', message: 'x' }])).toBe(1);
    expect(langkahDariGalat([{ field: 'no_hp_ortu', message: 'x' }])).toBe(2);
    expect(langkahDariGalat([{ field: 'captcha_token', message: 'x' }])).toBe(3);
    expect(langkahDariGalat([])).toBe(3);
  });
});

describe('keBodyDaftar', () => {
  it('membuang isian opsional kosong dan menyertakan captcha bila ada', () => {
    const b = keBodyDaftar('per-1', langkah1({ nama_ayah: '  ', asal_sekolah: ' SD 1 ' }), 'tok');
    expect(b).toMatchObject({ id_ppdb_periode: 'per-1', nik: '1271010101100001', asal_sekolah: 'SD 1', captcha_token: 'tok' });
    expect(b).not.toHaveProperty('nama_ayah');
    expect(b).not.toHaveProperty('nisn');
    expect(keBodyDaftar('per-1', langkah1())).not.toHaveProperty('captcha_token');
  });
});

describe('berkas', () => {
  it('menerima PDF, JPG, PNG sampai 10 MB', () => {
    expect(periksaBerkas({ type: 'application/pdf', size: 1000 })).toBeNull();
    expect(periksaBerkas({ type: 'image/jpeg', size: MAKS_BYTE_BERKAS })).toBeNull();
    expect(periksaBerkas({ type: 'image/png', size: 5 })).toBeNull();
  });

  it('menolak docx, berkas kosong, dan 11 MB', () => {
    expect(periksaBerkas({ type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 100 })).toContain('PDF');
    expect(periksaBerkas({ type: 'application/pdf', size: 0 })).toBe('Berkas kosong');
    expect(periksaBerkas({ type: 'application/pdf', size: 11 * 1024 * 1024 })).toContain('10 MB');
  });

  it('buatFormBerkas menaruh jenis_berkas sebelum file', () => {
    const fd = buatFormBerkas('AKTA_LAHIR', new Blob(['x']), 'akta.pdf');
    expect([...fd.keys()]).toEqual(['jenis_berkas', 'file']);
    expect(fd.get('jenis_berkas')).toBe('AKTA_LAHIR');
  });

  it('berkasWajibBelumAda hanya memuat berkas wajib yang belum terunggah', () => {
    const syarat = [
      { jenis_berkas: 'AKTA', nama: 'Akta', wajib: true },
      { jenis_berkas: 'KK', nama: 'KK', wajib: true },
      { jenis_berkas: 'FOTO', nama: 'Foto', wajib: false },
    ];
    expect(berkasWajibBelumAda(syarat, new Set(['AKTA'])).map((s) => s.jenis_berkas)).toEqual(['KK']);
  });
});

describe('lacak', () => {
  it('validasiLacak', () => {
    expect(validasiLacak('PPDB-2026-001', '2012-05-01')).toEqual([]);
    expect(validasiLacak('  ', '').map((g) => g.field)).toEqual(['no_pendaftaran', 'tanggal_lahir']);
  });

  it('setiap status pendaftaran punya pesan tindak lanjut', () => {
    expect(Object.keys(PESAN_LACAK).sort()).toEqual([...STATUS_PENDAFTARAN_LIST].sort());
  });
});

describe('admin pendaftar', () => {
  it('labelKelengkapan', () => {
    expect(labelKelengkapan({ berkas_valid: 3, berkas_diminta: 4, berkas_terunggah: 4 })).toBe('3/4 valid');
    expect(labelKelengkapan({ berkas_valid: 0, berkas_diminta: 0, berkas_terunggah: 0 })).toBe('-');
  });

  it('status yang boleh diproses dan difinalisasi', () => {
    expect(masihDiproses('DAFTAR')).toBe(true);
    expect(masihDiproses('VERIFIKASI')).toBe(true);
    expect(masihDiproses('DITERIMA')).toBe(false);
    expect(bolehFinalisasi('DITERIMA')).toBe(true);
    expect(bolehFinalisasi('DAFTAR_ULANG')).toBe(false);
  });

  it('catatan wajib bila berkas ditolak', () => {
    expect(validasiVerifikasiBerkas('DITOLAK', ' ')).not.toBeNull();
    expect(validasiVerifikasiBerkas('DITOLAK', 'Buram')).toBeNull();
    expect(validasiVerifikasiBerkas('VALID', '')).toBeNull();
    expect(validasiVerifikasiBerkas('VALID', 'a'.repeat(256))).not.toBeNull();
  });

  it('validasiSeleksi dan keBodySeleksi', () => {
    expect(validasiSeleksi('', '')).toEqual([]);
    expect(validasiSeleksi('85,5', '')).toEqual([]);
    expect(validasiSeleksi('101', '')[0]?.field).toBe('nilai_seleksi');
    expect(validasiSeleksi('80.123', '')[0]?.field).toBe('nilai_seleksi');
    expect(validasiSeleksi('abc', '')[0]?.field).toBe('nilai_seleksi');
    expect(keBodySeleksi('85,5', 'DITERIMA', ' bagus ')).toEqual({ hasil: 'DITERIMA', nilai_seleksi: 85.5, catatan: 'bagus' });
    expect(keBodySeleksi('', 'CADANGAN', '')).toEqual({ hasil: 'CADANGAN' });
  });

  it('validasiFinalisasi: NIS wajib, NISN 10 digit bila diisi', () => {
    expect(validasiFinalisasi('1001', '')).toEqual([]);
    expect(validasiFinalisasi('', '').map((g) => g.field)).toEqual(['nis']);
    expect(validasiFinalisasi('1001', '123')[0]?.field).toBe('nisn');
  });
});
