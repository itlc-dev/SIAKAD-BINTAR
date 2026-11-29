import type { MutasiSiswa } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  bolehKelolaMutasi,
  dariMutasiKeForm,
  formAwal,
  keBodyMutasi,
  keBodyUbahMutasi,
  labelAsalTujuan,
  pesanHapusMutasi,
  validasiMutasi,
  type FormMutasiNilai,
} from './mutasi';

const mutasi = (o: Partial<MutasiSiswa> = {}): MutasiSiswa => ({
  id: 'm-1',
  id_siswa: 'sw-1',
  id_semester: 'sm-1',
  jenis: 'KELUAR',
  tanggal: '2026-11-20',
  sekolah_asal_tujuan: 'SMAN 1',
  alasan: 'Pindah kota',
  no_surat: '012/SK/2026',
  created_at: '2026-11-20T01:00:00.000Z',
  updated_at: '2026-11-20T01:00:00.000Z',
  siswa: { id: 'sw-1', nisn: '1234567890', nis: '1001', nama_lengkap: 'Budi', jenis_kelamin: 'L', status_siswa: 'PINDAH' },
  semester: null,
  ...o,
});

const form = (o: Partial<FormMutasiNilai> = {}): FormMutasiNilai => ({ ...formAwal('2026-11-29'), id_siswa: 'sw-1', ...o });

describe('validasiMutasi', () => {
  it('KELUAR wajib memilih siswa', () => {
    expect(validasiMutasi(form({ id_siswa: '' }), 'tambah').map((g) => g.field)).toEqual(['id_siswa']);
    expect(validasiMutasi(form(), 'tambah')).toEqual([]);
  });

  it('MASUK siswa lama wajib memilih siswa, siswa baru tidak', () => {
    expect(validasiMutasi(form({ jenis: 'MASUK', sumber: 'LAMA', id_siswa: '' }), 'tambah')[0]?.field).toBe('id_siswa');
    expect(validasiMutasi(form({ jenis: 'MASUK', sumber: 'BARU', id_siswa: '' }), 'tambah')).toEqual([]);
  });

  it('mode ubah tidak memeriksa siswa', () => {
    expect(validasiMutasi(form({ id_siswa: '' }), 'ubah')).toEqual([]);
  });

  it('tanggal wajib dan batas panjang teks', () => {
    const galat = validasiMutasi(
      form({ tanggal: '', sekolah_asal_tujuan: 'a'.repeat(201), alasan: 'b'.repeat(1001), no_surat: 'c'.repeat(101) }),
      'tambah',
    );
    expect(galat.map((g) => g.field)).toEqual(['tanggal', 'sekolah_asal_tujuan', 'alasan', 'no_surat']);
  });
});

describe('keBodyMutasi', () => {
  it('KELUAR: id_siswa dan status_keluar, tanpa field kosong', () => {
    expect(keBodyMutasi(form({ status_keluar: 'KELUAR' }))).toEqual({
      jenis: 'KELUAR',
      tanggal: '2026-11-29',
      id_siswa: 'sw-1',
      status_keluar: 'KELUAR',
    });
  });

  it('menyertakan semester, sekolah, alasan, dan no surat yang terisi (dipangkas)', () => {
    const b = keBodyMutasi(form({ id_semester: 'sm-1', sekolah_asal_tujuan: ' SMAN 1 ', alasan: ' Pindah ', no_surat: ' 01 ' }));
    expect(b).toMatchObject({ id_semester: 'sm-1', sekolah_asal_tujuan: 'SMAN 1', alasan: 'Pindah', no_surat: '01' });
  });

  it('MASUK siswa lama: hanya id_siswa, tanpa status_keluar', () => {
    const b = keBodyMutasi(form({ jenis: 'MASUK', sumber: 'LAMA' }));
    expect(b).toMatchObject({ jenis: 'MASUK', id_siswa: 'sw-1' });
    expect('status_keluar' in b).toBe(false);
    expect('siswa_baru' in b).toBe(false);
  });

  it('MASUK siswa baru: siswa_baru tanpa id_siswa', () => {
    const b = keBodyMutasi(
      form({
        jenis: 'MASUK',
        sumber: 'BARU',
        id_siswa: 'sisa-pilihan-lama',
        siswa_baru: { nisn: '1234567890', nis: '1001', nama_lengkap: ' Siti ', tempat_lahir: '', tanggal_lahir: '2010-05-01', jenis_kelamin: 'P', agama: '', alamat: '', no_hp: '', email: '', tahun_masuk: '' },
      }),
    );
    expect('id_siswa' in b).toBe(false);
    expect(b.siswa_baru).toMatchObject({ nisn: '1234567890', nama_lengkap: 'Siti', jenis_kelamin: 'P' });
    expect(b.siswa_baru?.tempat_lahir).toBeUndefined();
  });
});

describe('keBodyUbahMutasi dan dariMutasiKeForm', () => {
  it('kolom opsional yang dikosongkan dikirim null', () => {
    const b = keBodyUbahMutasi(form({ id_semester: '', sekolah_asal_tujuan: ' ', alasan: '', no_surat: '' }));
    expect(b).toEqual({ id_semester: null, tanggal: '2026-11-29', sekolah_asal_tujuan: null, alasan: null, no_surat: null });
  });

  it('dariMutasiKeForm menyalin catatan; null menjadi string kosong', () => {
    expect(dariMutasiKeForm(mutasi({ id_semester: null, alasan: null }))).toMatchObject({
      jenis: 'KELUAR',
      id_siswa: 'sw-1',
      id_semester: '',
      alasan: '',
      no_surat: '012/SK/2026',
      tanggal: '2026-11-20',
    });
  });
});

describe('tampilan dan izin', () => {
  it('labelAsalTujuan: Dari untuk masuk, Ke untuk keluar, - bila kosong', () => {
    expect(labelAsalTujuan({ jenis: 'KELUAR', sekolah_asal_tujuan: 'SMAN 1' })).toBe('Ke SMAN 1');
    expect(labelAsalTujuan({ jenis: 'MASUK', sekolah_asal_tujuan: 'SMPN 2' })).toBe('Dari SMPN 2');
    expect(labelAsalTujuan({ jenis: 'MASUK', sekolah_asal_tujuan: null })).toBe('-');
  });

  it('bolehKelolaMutasi hanya admin unit dan TU', () => {
    expect(bolehKelolaMutasi(['STAF_TU'])).toBe(true);
    expect(bolehKelolaMutasi(['ADMIN_JENJANG'])).toBe(true);
    expect(bolehKelolaMutasi(['KEPALA_SEKOLAH', 'GURU_BK', 'WALI_KELAS'])).toBe(false);
  });

  it('pesanHapusMutasi menyebut pengaktifan kembali siswa', () => {
    expect(pesanHapusMutasi(true)).toContain('diaktifkan kembali');
    expect(pesanHapusMutasi(false)).not.toContain('diaktifkan');
  });
});
