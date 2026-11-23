import type { PeriodeUjianBaris } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { bodyBuat, bodyUbah, formDari, formKosong, peringatanAktifBersamaan, periksaFormPeriode, ringkasKartu } from './periode';

const periode = (o: Partial<PeriodeUjianBaris> = {}): PeriodeUjianBaris => ({
  id: 'p1', id_semester: 's1', nama_semester: 'Semester Ganjil', kode_tahun_ajaran: '2026/2027', semester_ke: 1, terkunci: false, jenis_ujian: 'PTS', tgl_mulai: '2026-11-09', tgl_selesai: '2026-11-20',
  is_active: true, status_penempatan: 'BELUM', jumlah_jadwal: 0, kartu: { REGULAR_UNLOCKED: 149, TEMPORARY_OVERRIDE: 0, EXPIRED_OVERRIDE: 2, BLOCKED: 129 }, ...o,
});
const isi = (o: Partial<ReturnType<typeof formKosong>> = {}): ReturnType<typeof formKosong> => ({ id_semester: 's1', jenis_ujian: 'PAS', tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-12', ...o });

describe('periksaFormPeriode', () => {
  it('form lengkap lolos', () => expect(periksaFormPeriode(isi(), true)).toEqual([]));
  it('form kosong: semua field wajib ditandai', () => {
    expect(periksaFormPeriode(formKosong(), true).map((g) => g.field)).toEqual(['id_semester', 'jenis_ujian', 'tgl_mulai', 'tgl_selesai']);
  });
  it('semester tidak diperiksa saat ubah (semester tidak bisa dipindah)', () => {
    expect(periksaFormPeriode(isi({ id_semester: '' }), false)).toEqual([]);
  });
  it('jenis hanya PTS atau PAS (BUG-061)', () => {
    expect(periksaFormPeriode(isi({ jenis_ujian: 'PTS' }), true)).toEqual([]);
    expect(periksaFormPeriode(isi({ jenis_ujian: '' }), true).map((g) => g.field)).toEqual(['jenis_ujian']);
    expect(periksaFormPeriode({ ...isi(), jenis_ujian: 'UTS' as never }, true).map((g) => g.field)).toEqual(['jenis_ujian']);
  });
  it('tanggal di luar rentang semester ditolak per field (BUG-060)', () => {
    const sem = { tgl_mulai: '2026-07-13', tgl_selesai: '2026-12-19' };
    expect(periksaFormPeriode(isi(), true, sem)).toEqual([]);
    expect(periksaFormPeriode(isi({ tgl_mulai: '2026-06-01', tgl_selesai: '2026-12-20' }), true, sem).map((g) => g.field)).toEqual(['tgl_mulai', 'tgl_selesai']);
  });
  it('selesai sebelum mulai ditolak; sama dengan mulai boleh', () => {
    expect(periksaFormPeriode(isi({ tgl_mulai: '2026-12-12', tgl_selesai: '2026-12-01' }), true)).toEqual([{ field: 'tgl_selesai', message: 'Tanggal selesai tidak boleh sebelum tanggal mulai' }]);
    expect(periksaFormPeriode(isi({ tgl_mulai: '2026-12-12', tgl_selesai: '2026-12-12' }), true)).toEqual([]);
  });
});

describe('bodyBuat dan bodyUbah', () => {
  it('bodyBuat memuat jenis terpilih', () => {
    expect(bodyBuat(isi({ jenis_ujian: 'PAS' }))).toEqual({ id_semester: 's1', jenis_ujian: 'PAS', tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-12' });
  });
  it('bodyUbah hanya memuat kolom yang berubah (memperpanjang tgl_selesai saja)', () => {
    const p = periode();
    expect(bodyUbah({ ...formDari(p), tgl_selesai: '2026-12-31' }, p)).toEqual({ tgl_selesai: '2026-12-31' });
  });
  it('bodyUbah kosong bila tidak ada yang berubah', () => {
    const p = periode();
    expect(bodyUbah({ ...formDari(p) }, p)).toEqual({});
  });
});

describe('ringkasKartu dan peringatanAktifBersamaan', () => {
  it('meringkas jumlah per status; null bila belum pernah dievaluasi', () => {
    expect(ringkasKartu(periode().kartu)).toBe('Lunas 149 · Terblokir 129 · Dispensasi 0 · Berakhir 2');
    expect(ringkasKartu({ REGULAR_UNLOCKED: 0, TEMPORARY_OVERRIDE: 0, EXPIRED_OVERRIDE: 0, BLOCKED: 0 })).toBeNull();
  });
  it('peringatan hanya bila dua periode atau lebih aktif', () => {
    expect(peringatanAktifBersamaan([periode(), periode({ id: 'p2', is_active: false })])).toBeNull();
    expect(peringatanAktifBersamaan([periode(), periode({ id: 'p2', jenis_ujian: 'PAS' })])).toContain('2 periode aktif bersamaan (PTS, PAS)');
  });
});
