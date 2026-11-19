import type { JenisTagihan } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { bodyGenerate, bodyJenis, bulanAwal, dariJenis, jenisBulanan, periksaGenerate, periksaJenis, type FormGenerate } from './tagihan-massal';

const SPP: JenisTagihan = {
  id: 'j-1', kode: 'SPP', nama: 'SPP Bulanan', kategori: 'SPP', nominal_default: 200000, is_recurring: true, frekuensi: 'BULANAN',
  is_active: true, created_at: '', updated_at: '',
};
const SERAGAM: JenisTagihan = { ...SPP, id: 'j-2', kode: 'SRG', nama: 'Seragam', kategori: 'LAINNYA', is_recurring: false, frekuensi: null };
const SEM = { tgl_mulai: '2026-07-13', tgl_selesai: '2026-12-19' };
const FORM: FormGenerate = { id_jenis_tagihan: 'j-1', id_semester: 's-1', bulan: '2026-11', tgl_jatuh_tempo: '2026-11-10', id_rombel: '' };

describe('jenis tagihan (KSR-04)', () => {
  it('bodyJenis: kode huruf besar, nominal angka, tidak berulang = frekuensi null', () => {
    expect(bodyJenis({ kode: ' spp ', nama: 'SPP', kategori: 'SPP', nominal_default: '200000', is_recurring: true, frekuensi: 'BULANAN', is_active: true }))
      .toEqual({ kode: 'SPP', nama: 'SPP', kategori: 'SPP', nominal_default: 200000, is_recurring: true, frekuensi: 'BULANAN', is_active: true });
    expect(bodyJenis({ kode: 'srg', nama: 'Seragam', kategori: 'LAINNYA', nominal_default: '300000', is_recurring: false, frekuensi: 'BULANAN', is_active: true }).frekuensi).toBeNull();
  });
  it('periksaJenis: kode, nominal > 0, frekuensi untuk berulang', () => {
    const f = periksaJenis({ kode: 'x', nominal_default: '0', is_recurring: true, frekuensi: '' }).map((g) => g.field);
    expect(f).toEqual(['kode', 'nominal_default', 'frekuensi']);
    expect(periksaJenis(dariJenis(SPP))).toEqual([]);
  });
});

describe('generate tagihan (KSR-05)', () => {
  it('bulan hanya dikirim untuk jenis bulanan; rombel kosong tidak dikirim', () => {
    expect(jenisBulanan(SPP)).toBe(true);
    expect(jenisBulanan(SERAGAM)).toBe(false);
    expect(bodyGenerate(FORM, SPP)).toEqual({ id_jenis_tagihan: 'j-1', id_semester: 's-1', bulan: '2026-11', tgl_jatuh_tempo: '2026-11-10' });
    expect(bodyGenerate({ ...FORM, id_rombel: 'r-1' }, SERAGAM)).toEqual({ id_jenis_tagihan: 'j-1', id_semester: 's-1', bulan: null, tgl_jatuh_tempo: '2026-11-10', id_rombel: 'r-1' });
  });
  it('periksaGenerate: bulan wajib dan di dalam semester untuk jenis bulanan; jatuh tempo wajib', () => {
    expect(periksaGenerate(FORM, SPP, SEM)).toEqual([]);
    expect(periksaGenerate({ ...FORM, bulan: '' }, SPP, SEM).map((g) => g.field)).toEqual(['bulan']);
    expect(periksaGenerate({ ...FORM, bulan: '2027-01' }, SPP, SEM).map((g) => g.field)).toEqual(['bulan']);
    expect(periksaGenerate({ ...FORM, bulan: '' }, SERAGAM, SEM)).toEqual([]);
    expect(periksaGenerate({ ...FORM, tgl_jatuh_tempo: '' }, SPP, SEM).map((g) => g.field)).toEqual(['tgl_jatuh_tempo']);
  });
  it('bulanAwal: bulan berjalan bila di dalam semester, selain itu bulan pertama semester', () => {
    expect(bulanAwal(SEM, '2026-11-19')).toBe('2026-11');
    expect(bulanAwal(SEM, '2027-03-01')).toBe('2026-07');
  });
});
