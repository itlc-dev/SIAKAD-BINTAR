import type { PeriodeInputNilai } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { dariIsoWib, jenisPeriodeK13, jenisPeriodeSumatif, keIsoWib, periodeTertutup, statusPeriode, waktuWib } from './periode';

const SEM = 'sem-1';
const p = (o: Partial<PeriodeInputNilai>): PeriodeInputNilai => ({
  id: 'p', id_semester: SEM, id_rombel: null, nama_rombel: null, jenis: 'SAS', mulai: '2026-12-01T00:00:00Z', selesai: '2026-12-08T00:00:00Z', berlaku: false,
  created_at: '2026-11-01T00:00:00Z', ...o,
});
const T = (iso: string) => new Date(iso);

describe('statusPeriode: meniru fn_guard_periode_input (BUG-116)', () => {
  it('tanpa periode untuk jenis itu = tidak dibatasi (sekolah belum mengatur)', () => {
    expect(statusPeriode([], 'SAS', SEM, 'r-1').status).toBe('TIDAK_DIBATASI');
    expect(statusPeriode([p({ jenis: 'STS' })], 'SAS', SEM, 'r-1').status).toBe('TIDAK_DIBATASI');
    expect(statusPeriode([p({ id_semester: 'lain' })], 'SAS', SEM, 'r-1').status).toBe('TIDAK_DIBATASI');
  });

  it('di dalam rentang = dibuka sampai selesai; tepat pada selesai sudah tutup, tepat pada mulai sudah buka', () => {
    expect(statusPeriode([p({})], 'SAS', SEM, 'r-1', T('2026-12-03T00:00:00Z'))).toEqual({ status: 'DIBUKA', sampai: '2026-12-08T00:00:00Z' });
    expect(statusPeriode([p({})], 'SAS', SEM, 'r-1', T('2026-12-01T00:00:00Z')).status).toBe('DIBUKA');
    expect(statusPeriode([p({})], 'SAS', SEM, 'r-1', T('2026-12-08T00:00:00Z')).status).toBe('DITUTUP');
  });

  it('sebelum mulai = belum dibuka (dengan waktu mulai terdekat), sesudah selesai = ditutup (sejak selesai terakhir)', () => {
    const dua = [p({ id: 'a', mulai: '2026-12-10T00:00:00Z', selesai: '2026-12-12T00:00:00Z' }), p({ id: 'b', mulai: '2026-12-01T00:00:00Z', selesai: '2026-12-03T00:00:00Z' })];
    expect(statusPeriode(dua, 'SAS', SEM, 'r-1', T('2026-11-20T00:00:00Z'))).toEqual({ status: 'BELUM_DIBUKA', mulai: '2026-12-01T00:00:00Z' });
    expect(statusPeriode(dua, 'SAS', SEM, 'r-1', T('2026-12-05T00:00:00Z'))).toEqual({ status: 'BELUM_DIBUKA', mulai: '2026-12-10T00:00:00Z' });
    expect(statusPeriode(dua, 'SAS', SEM, 'r-1', T('2026-12-20T00:00:00Z'))).toEqual({ status: 'DITUTUP', sejak: '2026-12-12T00:00:00Z' });
  });

  it('periode rombel lain tidak berlaku; periode tanpa rombel (semua rombel) berlaku untuk rombel mana pun', () => {
    const khusus = [p({ id_rombel: 'r-2' })];
    expect(statusPeriode(khusus, 'SAS', SEM, 'r-1', T('2026-12-03T00:00:00Z')).status).toBe('TIDAK_DIBATASI');
    expect(statusPeriode(khusus, 'SAS', SEM, 'r-2', T('2026-12-03T00:00:00Z')).status).toBe('DIBUKA');
    expect(statusPeriode([p({ id_rombel: null })], 'SAS', SEM, 'r-9', T('2026-12-03T00:00:00Z')).status).toBe('DIBUKA');
  });

  it('periode umum ditutup tetapi periode khusus rombel sedang dibuka = dibuka (salah satu yang berlaku cukup)', () => {
    const daftar = [p({ id: 'umum', mulai: '2026-11-01T00:00:00Z', selesai: '2026-11-05T00:00:00Z' }), p({ id: 'khusus', id_rombel: 'r-1', mulai: '2026-12-01T00:00:00Z', selesai: '2026-12-20T00:00:00Z' })];
    expect(statusPeriode(daftar, 'SAS', SEM, 'r-1', T('2026-12-10T00:00:00Z')).status).toBe('DIBUKA');
    expect(statusPeriode(daftar, 'SAS', SEM, 'r-2', T('2026-12-10T00:00:00Z')).status).toBe('DITUTUP');
    expect(periodeTertutup([], 'SAS', SEM, 'r-1', T('2026-12-10T00:00:00Z'))).toBe(false);
    expect(periodeTertutup(daftar, 'SAS', SEM, 'r-1', T('2026-12-10T00:00:00Z'))).toBe(false);
    expect(periodeTertutup(daftar, 'SAS', SEM, 'r-2', T('2026-12-10T00:00:00Z'))).toBe(true);
    expect(periodeTertutup(daftar, 'SAS', SEM, 'r-2', T('2026-10-01T00:00:00Z'))).toBe(true);
  });
});

describe('jenisPeriodeSumatif', () => {
  it('SLM memakai HARIAN, STS dan SAS memakai jenisnya sendiri (sama dengan penjaga di database)', () => {
    expect(jenisPeriodeSumatif('SLM')).toBe('HARIAN');
    expect(jenisPeriodeSumatif('STS')).toBe('STS');
    expect(jenisPeriodeSumatif('SAS')).toBe('SAS');
  });
});

describe('jenisPeriodeK13', () => {
  it('PTS memakai STS, PAS memakai SAS, dan HARIAN/Keterampilan memakai HARIAN (sama dengan 25_periode_input.sql)', () => {
    expect(jenisPeriodeK13('HARIAN')).toBe('HARIAN');
    expect(jenisPeriodeK13('PTS')).toBe('STS');
    expect(jenisPeriodeK13('PAS')).toBe('SAS');
    expect(jenisPeriodeK13('PRAKTIK')).toBe('HARIAN');
    expect(jenisPeriodeK13('PRODUK')).toBe('HARIAN');
    expect(jenisPeriodeK13('PROYEK')).toBe('HARIAN');
    expect(jenisPeriodeK13('PORTOFOLIO')).toBe('HARIAN');
  });
});

describe('waktu WIB', () => {
  it('keIsoWib menggabungkan tanggal dan jam WIB dengan zona +07:00; masukan salah = null', () => {
    expect(keIsoWib('2026-12-01', '07:30')).toBe('2026-12-01T07:30:00+07:00');
    expect(Date.parse(keIsoWib('2026-12-01', '07:00')!)).toBe(Date.parse('2026-12-01T00:00:00Z'));
    expect(keIsoWib('2026-12-01', '24:00')).toBeNull();
    expect(keIsoWib('2026-12-01', '7:30')).toBeNull();
    expect(keIsoWib('', '07:30')).toBeNull();
  });

  it('waktuWib menampilkan jam WIB (UTC+7) dan menyebut zona', () => {
    const s = waktuWib('2026-11-23T06:00:00Z');
    expect(s).toContain('WIB');
    expect(s).toMatch(/13[.:]00/);
    expect(waktuWib('bukan-tanggal')).toBe('bukan-tanggal');
  });

  it('dariIsoWib memecah ISO UTC ke tanggal dan jam WIB (termasuk ganti hari)', () => {
    expect(dariIsoWib('2026-12-01T00:30:00Z')).toEqual({ tanggal: '2026-12-01', jam: '07:30' });
    expect(dariIsoWib('2026-12-01T17:15:00Z')).toEqual({ tanggal: '2026-12-02', jam: '00:15' });
    expect(dariIsoWib('bukan-tanggal')).toEqual({ tanggal: '', jam: '' });
  });
});
