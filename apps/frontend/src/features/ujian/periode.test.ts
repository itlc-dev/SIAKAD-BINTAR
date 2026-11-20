import type { PeriodeUjianBaris } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { bodyBuat, bodyUbah, formDari, formKosong, peringatanAktifBersamaan, periksaFormPeriode, ringkasKartu } from './periode';

const periode = (o: Partial<PeriodeUjianBaris> = {}): PeriodeUjianBaris => ({
  id: 'p1', id_semester: 's1', nama_semester: 'Semester Ganjil', jenis_ujian: 'PTS', tgl_mulai: '2026-11-09', tgl_selesai: '2026-11-20',
  is_active: true, status_penempatan: 'BELUM', jumlah_jadwal: 0, kartu: { REGULAR_UNLOCKED: 149, TEMPORARY_OVERRIDE: 0, EXPIRED_OVERRIDE: 2, BLOCKED: 129 }, ...o,
});
const isi = (o: Partial<ReturnType<typeof formKosong>> = {}) => ({ id_semester: 's1', jenis_ujian: 'PAS', tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-12', ...o });

describe('periksaFormPeriode', () => {
  it('form lengkap lolos', () => expect(periksaFormPeriode(isi(), true)).toEqual([]));
  it('form kosong: semua field wajib ditandai', () => {
    expect(periksaFormPeriode(formKosong(), true).map((g) => g.field)).toEqual(['id_semester', 'jenis_ujian', 'tgl_mulai', 'tgl_selesai']);
  });
  it('semester tidak diperiksa saat ubah (semester tidak bisa dipindah)', () => {
    expect(periksaFormPeriode(isi({ id_semester: '' }), false)).toEqual([]);
  });
  it('jenis huruf kecil dinormalkan dulu, jenis ber-spasi atau terlalu pendek ditolak', () => {
    expect(periksaFormPeriode(isi({ jenis_ujian: ' pts ' }), true)).toEqual([]);
    expect(periksaFormPeriode(isi({ jenis_ujian: 'P' }), true).map((g) => g.field)).toEqual(['jenis_ujian']);
    expect(periksaFormPeriode(isi({ jenis_ujian: 'ujian tengah' }), true).map((g) => g.field)).toEqual(['jenis_ujian']);
  });
  it('selesai sebelum mulai ditolak; sama dengan mulai boleh', () => {
    expect(periksaFormPeriode(isi({ tgl_mulai: '2026-12-12', tgl_selesai: '2026-12-01' }), true)).toEqual([{ field: 'tgl_selesai', message: 'Tanggal selesai tidak boleh sebelum tanggal mulai' }]);
    expect(periksaFormPeriode(isi({ tgl_mulai: '2026-12-12', tgl_selesai: '2026-12-12' }), true)).toEqual([]);
  });
});

describe('bodyBuat dan bodyUbah', () => {
  it('bodyBuat membesarkan jenis dan memangkas spasi', () => {
    expect(bodyBuat(isi({ jenis_ujian: ' pas ' }))).toEqual({ id_semester: 's1', jenis_ujian: 'PAS', tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-12' });
  });
  it('bodyUbah hanya memuat kolom yang berubah (memperpanjang tgl_selesai saja)', () => {
    const p = periode();
    expect(bodyUbah({ ...formDari(p), tgl_selesai: '2026-12-31' }, p)).toEqual({ tgl_selesai: '2026-12-31' });
  });
  it('bodyUbah kosong bila tidak ada yang berubah (jenis beda huruf besar kecil dianggap sama)', () => {
    const p = periode();
    expect(bodyUbah({ ...formDari(p), jenis_ujian: 'pts' }, p)).toEqual({});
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
