import { JENJANG_LIST } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { INFO_SIAKAD_LOGIN, INFO_SSO_LOGIN, INFO_YAYASAN_LOGIN, infoJenjangAktif, infoTargetUnit, PILIHAN_JENJANG_LOGIN } from './jenjang-login';

describe('jenjang-login', () => {
  it('mencakup seluruh jenjang di JENJANG_LIST tepat sekali', () => {
    const ids = PILIHAN_JENJANG_LOGIN.map((item) => item.id);
    expect(ids).toHaveLength(JENJANG_LIST.length);
    for (const j of JENJANG_LIST) {
      expect(ids).toContain(j);
    }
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
