import { JENJANG_LIST } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { INFO_SIAKAD_LOGIN, INFO_SSO_LOGIN, INFO_YAYASAN_LOGIN, infoJenjangAktif, infoTargetUnit, PILIHAN_JENJANG_LOGIN } from './jenjang-login';

describe('jenjang-login', () => {
  it('pemilih jenjang memuat semua sekolah nyata di JENJANG_LIST tepat sekali, tanpa DEMO', () => {
    const ids = PILIHAN_JENJANG_LOGIN.map((item) => item.id);
    const nyata = JENJANG_LIST.filter((j) => j !== 'DEMO');
    expect(ids).toHaveLength(nyata.length);
    for (const j of nyata) {
      expect(ids).toContain(j);
    }
    expect(ids).not.toContain('DEMO');
  });

  it('host demo tetap mendapat tampilan login sendiri walau tidak ada di pemilih', () => {
    expect(infoJenjangAktif({ mode: 'jenjang', jenjang: 'DEMO' })).toMatchObject({ id: 'DEMO', nama: 'Sekolah Demo SIAKAD' });
    expect(infoTargetUnit('DEMO')).toMatchObject({ id: 'DEMO', subjudul: 'Masuk ke SIAKAD Demo' });
  });

  it('memetakan setiap mode host ke informasi tampilan login yang sesuai', () => {
    expect(infoJenjangAktif({ mode: 'jenjang', jenjang: 'SD' })).toMatchObject({
      id: 'SD',
      abbr: 'SD',
      nama: 'Sekolah Dasar',
      subjudul: 'Masuk ke SIAKAD SD',
      pillText: 'SIAKAD SD',
    });
    expect(infoJenjangAktif({ mode: 'jenjang', jenjang: 'MTS' })).toMatchObject({
      id: 'MTS',
      abbr: 'MTs',
      nama: 'Madrasah Tsanawiyah',
      subjudul: 'Masuk ke SIAKAD MTs',
    });
    expect(infoJenjangAktif({ mode: 'jenjang', jenjang: 'SMKBM' })).toMatchObject({
      id: 'SMKBM',
      abbr: 'SMK-BM',
      nama: 'SMK Bisnis dan Manajemen',
      subjudul: 'Masuk ke SIAKAD SMK-BM',
    });
    expect(infoJenjangAktif({ mode: 'jenjang', jenjang: 'SMKTR' })).toMatchObject({
      id: 'SMKTR',
      abbr: 'SMK-TR',
      nama: 'SMK Teknologi dan Rekayasa',
      subjudul: 'Masuk ke SIAKAD SMK-TR',
    });
    expect(infoJenjangAktif({ mode: 'yayasan', jenjang: null })).toEqual(INFO_YAYASAN_LOGIN);
    expect(infoJenjangAktif({ mode: 'sso', jenjang: null })).toEqual(INFO_SSO_LOGIN);
    expect(infoJenjangAktif({ mode: 'siakad', jenjang: null })).toEqual(INFO_SIAKAD_LOGIN);
    expect(infoJenjangAktif({ mode: 'perpustakaan', jenjang: null })).toMatchObject({ id: 'perpustakaan', nama: 'Perpustakaan Bina Taruna' });
    expect(infoTargetUnit('admin')).toEqual(INFO_YAYASAN_LOGIN);
    expect(infoTargetUnit('SMKTR').abbr).toBe('SMK-TR');
  });
});
