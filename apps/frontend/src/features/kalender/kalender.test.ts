import type { AgendaKalender } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  adalahLibur,
  agendaPadaTanggal,
  bangunGridBulan,
  bulanSekarang,
  bulanValid,
  dariAgendaKeForm,
  formAwal,
  geserBulan,
  keBodyBuat,
  keBodyUbah,
  labelBulan,
  labelRentang,
  validasiForm,
  type FormAgendaNilai,
} from './kalender';

const agenda = (o: Partial<AgendaKalender> = {}): AgendaKalender => ({
  id: 'a-1',
  judul: 'Libur Natal',
  deskripsi: null,
  jenis: 'LIBUR',
  tgl_mulai: '2026-12-25',
  tgl_selesai: '2026-12-25',
  kode_jenjang: null,
  tahun_ajaran: '2026/2027',
  warna: null,
  dibuat_oleh: 'u-1',
  nama_pembuat: 'Super Admin',
  created_at: '2026-11-01T00:00:00.000Z',
  updated_at: '2026-11-01T00:00:00.000Z',
  ...o,
});

const form = (o: Partial<FormAgendaNilai> = {}): FormAgendaNilai => ({
  ...formAwal('SMA', '2026-12-01'),
  judul: 'Penilaian Akhir Semester',
  ...o,
});

describe('navigasi bulan', () => {
  it('bulanSekarang memakai tanggal lokal', () => {
    expect(bulanSekarang(new Date(2026, 10, 30, 23, 30))).toBe('2026-11');
  });

  it('geserBulan melewati pergantian tahun ke dua arah', () => {
    expect(geserBulan('2026-12', 1)).toBe('2027-01');
    expect(geserBulan('2026-01', -1)).toBe('2025-12');
    expect(geserBulan('2026-11', 0)).toBe('2026-11');
    expect(geserBulan('2026-11', 14)).toBe('2028-01');
  });

  it('labelBulan dan bulanValid', () => {
    expect(labelBulan('2026-11')).toBe('November 2026');
    expect(bulanValid('2026-13')).toBe(false);
    expect(bulanValid('2026-1')).toBe(false);
    expect(bulanValid('2026-02')).toBe(true);
  });
});

describe('bangunGridBulan', () => {
  it('November 2026 (1 Nov = Minggu): 6 baris Senin–Minggu, hari pertama di kolom terakhir', () => {
    const grid = bangunGridBulan('2026-11');
    expect(grid).toHaveLength(6);
    expect(grid.every((w) => w.length === 7)).toBe(true);
    expect(grid[0]?.[0]?.tanggal).toBe('2026-10-26');
    expect(grid[0]?.[6]).toEqual({ tanggal: '2026-11-01', dalamBulan: true, minggu: true });
    expect(grid[0]?.[5]?.dalamBulan).toBe(false);
    expect(grid[5]?.[0]?.tanggal).toBe('2026-11-30');
  });

  it('Februari 2027 (28 hari, mulai Senin) pas 4 baris tanpa limpahan', () => {
    const grid = bangunGridBulan('2027-02');
    expect(grid).toHaveLength(4);
    expect(grid.flat().every((s) => s.dalamBulan)).toBe(true);
  });

  it('Februari 2028 (kabisat) memuat tanggal 29', () => {
    const tanggal = bangunGridBulan('2028-02').flat().filter((s) => s.dalamBulan).map((s) => s.tanggal);
    expect(tanggal).toHaveLength(29);
    expect(tanggal.at(-1)).toBe('2028-02-29');
  });

  it('hanya kolom ketujuh yang ditandai Minggu', () => {
    for (const w of bangunGridBulan('2026-12')) {
      expect(w.map((s) => s.minggu)).toEqual([false, false, false, false, false, false, true]);
    }
  });
});

describe('agendaPadaTanggal / adalahLibur', () => {
  const daftar = [
    agenda({ id: 'libur', tgl_mulai: '2026-12-24', tgl_selesai: '2026-12-26' }),
    agenda({ id: 'ujian', jenis: 'UJIAN', tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-05' }),
  ];

  it('rentang bersifat inklusif di kedua ujung', () => {
    expect(agendaPadaTanggal(daftar, '2026-12-24').map((a) => a.id)).toEqual(['libur']);
    expect(agendaPadaTanggal(daftar, '2026-12-26').map((a) => a.id)).toEqual(['libur']);
    expect(agendaPadaTanggal(daftar, '2026-12-27')).toEqual([]);
    expect(agendaPadaTanggal(daftar, '2026-12-05').map((a) => a.id)).toEqual(['ujian']);
  });

  it('tanggal merah hanya untuk agenda berjenis LIBUR', () => {
    expect(adalahLibur(daftar, '2026-12-25')).toBe(true);
    expect(adalahLibur(daftar, '2026-12-03')).toBe(false);
  });
});

describe('labelRentang', () => {
  it('satu hari, satu bulan, lintas bulan, lintas tahun', () => {
    expect(labelRentang({ tgl_mulai: '2026-12-25', tgl_selesai: '2026-12-25' })).toBe('25 Desember 2026');
    expect(labelRentang({ tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-05' })).toBe('1–5 Desember 2026');
    expect(labelRentang({ tgl_mulai: '2026-11-28', tgl_selesai: '2026-12-02' })).toBe('28 Nov – 2 Des 2026');
    expect(labelRentang({ tgl_mulai: '2026-12-28', tgl_selesai: '2027-01-02' })).toBe('28 Des 2026 – 2 Jan 2027');
  });
});

describe('validasiForm', () => {
  it('lolos untuk isian yang benar', () => {
    expect(validasiForm(form())).toEqual([]);
  });

  it('judul kosong, tanggal kosong, dan tahun ajaran salah format', () => {
    const galat = validasiForm(form({ judul: '  ', tgl_mulai: '', tgl_selesai: '', tahun_ajaran: '2026-2027' }));
    expect(galat.map((g) => g.field)).toEqual(['judul', 'tgl_mulai', 'tgl_selesai', 'tahun_ajaran']);
  });

  it('menolak tanggal selesai sebelum tanggal mulai, menerima satu hari', () => {
    expect(validasiForm(form({ tgl_mulai: '2026-12-05', tgl_selesai: '2026-12-01' }))[0]?.field).toBe('tgl_selesai');
    expect(validasiForm(form({ tgl_mulai: '2026-12-05', tgl_selesai: '2026-12-05' }))).toEqual([]);
  });

  it('menolak judul 201 karakter dan deskripsi 2001 karakter', () => {
    const galat = validasiForm(form({ judul: 'a'.repeat(201), deskripsi: 'b'.repeat(2001) }));
    expect(galat.map((g) => g.field)).toEqual(['judul', 'deskripsi']);
  });
});

describe('keBodyBuat / keBodyUbah', () => {
  it('buat: tidak mengirim field opsional kosong; jenjang kosong = seluruh yayasan', () => {
    const body = keBodyBuat(form({ kode_jenjang: '', judul: ' Rapat ' }));
    expect(body).toEqual({ judul: 'Rapat', jenis: 'AKADEMIK', tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-01' });
    expect('kode_jenjang' in body).toBe(false);
  });

  it('buat: menyertakan deskripsi, tahun ajaran, dan jenjang bila terisi', () => {
    const body = keBodyBuat(form({ deskripsi: ' Rinci ', tahun_ajaran: '2026/2027' }));
    expect(body).toMatchObject({ deskripsi: 'Rinci', tahun_ajaran: '2026/2027', kode_jenjang: 'SMA' });
  });

  it('ubah: field yang dikosongkan dikirim null agar tersimpan', () => {
    const body = keBodyUbah(form({ kode_jenjang: '', deskripsi: '', tahun_ajaran: '' }));
    expect(body).toMatchObject({ deskripsi: null, tahun_ajaran: null, kode_jenjang: null });
  });

  it('dariAgendaKeForm: null menjadi string kosong', () => {
    expect(dariAgendaKeForm(agenda())).toMatchObject({ deskripsi: '', kode_jenjang: '', tahun_ajaran: '2026/2027' });
  });
});
