import type { SuratDigitalItem, TemplateSuratItem } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  adalahStafSurat,
  bolehAjukanSurat,
  bolehTandatangani,
  bolehUbahSurat,
  fieldManual,
  isianAwal,
  keBodyBuatSurat,
  keBodyUbahSurat,
  labelField,
  labelPenerima,
  MAKS_PANJANG_ISIAN,
  pdfSiap,
  validasiFormSurat,
} from './surat';

const template = (placeholder_fields: string[]): Pick<TemplateSuratItem, 'placeholder_fields'> => ({ placeholder_fields });

const surat = (o: Partial<SuratDigitalItem> = {}): SuratDigitalItem => ({
  id: 's-1',
  id_template: 't-1',
  kode_template: 'KET_AKTIF',
  nama_template: 'Keterangan Aktif',
  no_surat: null,
  id_siswa: 'sw-1',
  nama_siswa: 'Budi',
  nis: '1234',
  nisn: null,
  jenis_surat: 'KETERANGAN_AKTIF',
  status_surat: 'DRAFT',
  id_penanda_tangan: null,
  nama_penanda_tangan: null,
  is_locked: false,
  signed_at: null,
  status_pdf: 'BELUM_SIAP',
  id_storage_object_pdf: null,
  created_at: '2026-11-20T01:00:00.000Z',
  updated_at: '2026-11-20T01:00:00.000Z',
  ...o,
});

describe('fieldManual', () => {
  it('membuang placeholder otomatis dan duplikat, mempertahankan urutan', () => {
    const t = template(['nama_siswa', 'no_surat', 'keperluan', 'tanggal_surat', 'keperluan', 'nama_orang_tua']);
    expect(fieldManual(t)).toEqual(['keperluan', 'nama_orang_tua']);
  });

  it('template kosong atau tidak ada menghasilkan daftar kosong', () => {
    expect(fieldManual(template([]))).toEqual([]);
    expect(fieldManual(null)).toEqual([]);
    expect(fieldManual(undefined)).toEqual([]);
  });
});

describe('isianAwal dan labelField', () => {
  it('mempertahankan nilai yang sudah ada dan mengosongkan sisanya', () => {
    expect(isianAwal(['keperluan', 'catatan'], { keperluan: 'Beasiswa', lama: 'x' })).toEqual({ keperluan: 'Beasiswa', catatan: '' });
  });

  it('labelField mengubah snake_case menjadi kalimat', () => {
    expect(labelField('nama_orang_tua')).toBe('Nama orang tua');
    expect(labelField('keperluan')).toBe('Keperluan');
  });
});

describe('validasiFormSurat', () => {
  const field = ['keperluan'];
  it('lolos untuk isian yang benar, siswa boleh kosong', () => {
    expect(validasiFormSurat({ id_template: 't-1', id_siswa: '', data_isian: { keperluan: 'Beasiswa' } }, field)).toEqual([]);
  });

  it('template wajib dipilih', () => {
    expect(validasiFormSurat({ id_template: '', id_siswa: '', data_isian: {} }, [])[0]?.field).toBe('id_template');
  });

  it('menolak nilai isian lebih dari 2000 karakter dan nama isian yang tidak sah', () => {
    const panjang = validasiFormSurat({ id_template: 't', id_siswa: '', data_isian: { keperluan: 'a'.repeat(MAKS_PANJANG_ISIAN + 1) } }, field);
    expect(panjang[0]?.field).toBe('data_isian.keperluan');
    const salah = validasiFormSurat({ id_template: 't', id_siswa: '', data_isian: {} }, ['nama-salah']);
    expect(salah[0]?.field).toBe('data_isian.nama-salah');
  });
});

describe('keBodyBuatSurat / keBodyUbahSurat', () => {
  const field = ['keperluan'];
  it('buat: tidak mengirim id_siswa kosong, hanya isian milik template, nilai dipangkas', () => {
    const body = keBodyBuatSurat({ id_template: 't-1', id_siswa: '', data_isian: { keperluan: ' Beasiswa ', sisa: 'lama' } }, field);
    expect(body).toEqual({ id_template: 't-1', data_isian: { keperluan: 'Beasiswa' } });
  });

  it('buat: menyertakan id_siswa bila dipilih', () => {
    expect(keBodyBuatSurat({ id_template: 't-1', id_siswa: 'sw-1', data_isian: {} }, []).id_siswa).toBe('sw-1');
  });

  it('ubah: siswa kosong dikirim null untuk melepas, tanpa id_template', () => {
    const body = keBodyUbahSurat({ id_template: 't-1', id_siswa: '', data_isian: { keperluan: 'X' } }, field);
    expect(body).toEqual({ id_siswa: null, data_isian: { keperluan: 'X' } });
  });
});

describe('izin aksi', () => {
  it('adalahStafSurat: admin unit, TU, dan SUPER_ADMIN', () => {
    expect(adalahStafSurat(['STAF_TU'])).toBe(true);
    expect(adalahStafSurat(['ADMIN_JENJANG'])).toBe(true);
    expect(adalahStafSurat(['SUPER_ADMIN'])).toBe(true);
    expect(adalahStafSurat(['KEPALA_SEKOLAH'])).toBe(false);
  });

  it('ubah dan ajukan hanya untuk DRAFT yang belum terkunci', () => {
    expect(bolehUbahSurat(surat(), ['STAF_TU'])).toBe(true);
    expect(bolehAjukanSurat(surat(), ['ADMIN_JENJANG'])).toBe(true);
    expect(bolehUbahSurat(surat(), ['SUPER_ADMIN'])).toBe(true);
    expect(bolehAjukanSurat(surat(), ['SUPER_ADMIN'])).toBe(true);
    expect(bolehUbahSurat(surat({ status_surat: 'DIAJUKAN' }), ['STAF_TU'])).toBe(false);
    expect(bolehUbahSurat(surat({ is_locked: true }), ['STAF_TU'])).toBe(false);
    expect(bolehUbahSurat(surat(), ['KEPALA_SEKOLAH'])).toBe(false);
  });

  it('tanda tangan hanya kepala sekolah atau SUPER_ADMIN pada surat DIAJUKAN', () => {
    expect(bolehTandatangani(surat({ status_surat: 'DIAJUKAN' }), ['KEPALA_SEKOLAH'])).toBe(true);
    expect(bolehTandatangani(surat({ status_surat: 'DIAJUKAN' }), ['SUPER_ADMIN'])).toBe(true);
    expect(bolehTandatangani(surat({ status_surat: 'DRAFT' }), ['KEPALA_SEKOLAH'])).toBe(false);
    expect(bolehTandatangani(surat({ status_surat: 'DRAFT' }), ['SUPER_ADMIN'])).toBe(false);
    expect(bolehTandatangani(surat({ status_surat: 'DITANDATANGANI' }), ['KEPALA_SEKOLAH'])).toBe(false);
    expect(bolehTandatangani(surat({ status_surat: 'DIAJUKAN' }), ['ADMIN_JENJANG'])).toBe(false);
  });
});

describe('tampilan', () => {
  it('pdfSiap hanya bila status_pdf SIAP', () => {
    expect(pdfSiap(surat({ status_pdf: 'SIAP' }))).toBe(true);
    expect(pdfSiap(surat({ status_pdf: 'DIPROSES' }))).toBe(false);
  });

  it('labelPenerima: nama dengan NIS, nama saja, atau Umum', () => {
    expect(labelPenerima({ nama_siswa: 'Budi', nis: '1234' })).toBe('Budi (1234)');
    expect(labelPenerima({ nama_siswa: 'Budi', nis: null })).toBe('Budi');
    expect(labelPenerima({ nama_siswa: null, nis: null })).toBe('Umum');
  });
});
