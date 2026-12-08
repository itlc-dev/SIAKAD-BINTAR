import type { PengaduanItem, PengaduanResponItem } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  bolehEskalasi,
  bolehKelolaPengaduan,
  FORM_PENGADUAN_AWAL,
  keBodyPengaduan,
  labelJenis,
  namaPelapor,
  sudahTuntas,
  urutkanRespon,
  validasiAlasan,
  validasiFormPengaduan,
  validasiRespon,
  type FormPengaduanNilai,
} from './pengaduan';

const item = (o: Partial<PengaduanItem> = {}): PengaduanItem => ({
  id: 'p-1',
  jenjang: 'SMA',
  jenis_pengaduan: 'AKADEMIK',
  tujuan_pengaduan: 'BK',
  subjek: 'Nilai tidak sesuai',
  isi_pengaduan: 'Nilai PTS saya belum masuk.',
  prioritas: 'NORMAL',
  status: 'BARU',
  is_anonim: false,
  sudah_dieskalasi: false,
  id_pelapor: 'u-1',
  nama_pelapor: 'Budi',
  id_penanganan: null,
  nama_penanganan: null,
  jumlah_respon: 0,
  created_at: '2026-11-20T01:00:00.000Z',
  updated_at: '2026-11-20T01:00:00.000Z',
  ...o,
});

const form = (o: Partial<FormPengaduanNilai> = {}): FormPengaduanNilai => ({
  ...FORM_PENGADUAN_AWAL,
  subjek: 'Nilai tidak sesuai',
  isi_pengaduan: 'Nilai PTS saya belum masuk.',
  ...o,
});

describe('validasiFormPengaduan', () => {
  it('lolos untuk isian yang benar', () => {
    expect(validasiFormPengaduan(form())).toEqual([]);
  });

  it('menolak subjek dan isi yang terlalu pendek (spasi tidak dihitung)', () => {
    const galat = validasiFormPengaduan(form({ subjek: ' ab ', isi_pengaduan: ' x ' }));
    expect(galat.map((g) => g.field)).toEqual(['subjek', 'isi_pengaduan']);
  });

  it('menolak subjek 201 karakter dan isi 5001 karakter', () => {
    const galat = validasiFormPengaduan(form({ subjek: 'a'.repeat(201), isi_pengaduan: 'b'.repeat(5001) }));
    expect(galat.map((g) => g.field)).toEqual(['subjek', 'isi_pengaduan']);
  });
});

describe('keBodyPengaduan', () => {
  it('memangkas spasi dan membawa anonim, prioritas, serta tujuan', () => {
    const body = keBodyPengaduan(form({ subjek: '  Judul  ', isi_pengaduan: ' Isi lengkap ', is_anonim: true, tujuan_pengaduan: 'ADMIN' }));
    expect(body).toEqual({
      jenis_pengaduan: 'AKADEMIK',
      tujuan_pengaduan: 'ADMIN',
      subjek: 'Judul',
      isi_pengaduan: 'Isi lengkap',
      prioritas: 'NORMAL',
      is_anonim: true,
    });
  });
});

describe('validasiRespon dan validasiAlasan', () => {
  it('balasan wajib terisi dan maksimal 3000 karakter', () => {
    expect(validasiRespon('   ')).not.toBeNull();
    expect(validasiRespon('Baik, kami cek.')).toBeNull();
    expect(validasiRespon('a'.repeat(3001))).not.toBeNull();
    expect(validasiRespon('a'.repeat(3000))).toBeNull();
  });

  it('alasan eskalasi 3-1000 karakter', () => {
    expect(validasiAlasan('ab')).not.toBeNull();
    expect(validasiAlasan('Perlu keputusan yayasan')).toBeNull();
    expect(validasiAlasan('a'.repeat(1001))).not.toBeNull();
  });
});

describe('bolehKelolaPengaduan', () => {
  it('admin unit menangani BK dan ADMIN, tidak YAYASAN', () => {
    expect(bolehKelolaPengaduan(item({ tujuan_pengaduan: 'BK' }), ['ADMIN_JENJANG'])).toBe(true);
    expect(bolehKelolaPengaduan(item({ tujuan_pengaduan: 'ADMIN' }), ['ADMIN_JENJANG'])).toBe(true);
    expect(bolehKelolaPengaduan(item({ tujuan_pengaduan: 'YAYASAN' }), ['ADMIN_JENJANG'])).toBe(false);
  });

  it('SUPER_ADMIN boleh mengelola BK, ADMIN, dan YAYASAN', () => {
    expect(bolehKelolaPengaduan(item({ tujuan_pengaduan: 'BK' }), ['SUPER_ADMIN'])).toBe(true);
    expect(bolehKelolaPengaduan(item({ tujuan_pengaduan: 'ADMIN' }), ['SUPER_ADMIN'])).toBe(true);
    expect(bolehKelolaPengaduan(item({ tujuan_pengaduan: 'YAYASAN' }), ['SUPER_ADMIN'])).toBe(true);
  });

  it('YAYASAN hanya mengelola tujuan YAYASAN, bukan BK atau ADMIN', () => {
    expect(bolehKelolaPengaduan(item({ tujuan_pengaduan: 'YAYASAN' }), ['YAYASAN'])).toBe(true);
    expect(bolehKelolaPengaduan(item({ tujuan_pengaduan: 'BK' }), ['YAYASAN'])).toBe(false);
    expect(bolehKelolaPengaduan(item({ tujuan_pengaduan: 'ADMIN' }), ['YAYASAN'])).toBe(false);
  });

  it('guru BK hanya tujuan BK', () => {
    expect(bolehKelolaPengaduan(item({ tujuan_pengaduan: 'BK' }), ['GURU_BK'])).toBe(true);
    expect(bolehKelolaPengaduan(item({ tujuan_pengaduan: 'ADMIN' }), ['GURU_BK'])).toBe(false);
  });

  it('kepala sekolah dan peran lain hanya membaca', () => {
    expect(bolehKelolaPengaduan(item(), ['KEPALA_SEKOLAH'])).toBe(false);
    expect(bolehKelolaPengaduan(item(), ['GURU'])).toBe(false);
  });
});

describe('bolehEskalasi', () => {
  it('hanya selama belum dieskalasi, belum bertujuan YAYASAN, dan masih boleh dikelola', () => {
    expect(bolehEskalasi(item(), ['GURU_BK'])).toBe(true);
    expect(bolehEskalasi(item({ sudah_dieskalasi: true }), ['GURU_BK'])).toBe(false);
    // Setelah eskalasi, server mengubah tujuan menjadi YAYASAN.
    expect(bolehEskalasi(item({ tujuan_pengaduan: 'YAYASAN', sudah_dieskalasi: true }), ['ADMIN_JENJANG'])).toBe(false);
    expect(bolehEskalasi(item({ tujuan_pengaduan: 'BK' }), ['SUPER_ADMIN'])).toBe(true);
    expect(bolehEskalasi(item({ tujuan_pengaduan: 'ADMIN' }), ['SUPER_ADMIN'])).toBe(true);
    expect(bolehEskalasi(item({ tujuan_pengaduan: 'YAYASAN', sudah_dieskalasi: false }), ['SUPER_ADMIN'])).toBe(false);
    expect(bolehEskalasi(item({ tujuan_pengaduan: 'YAYASAN', sudah_dieskalasi: true }), ['SUPER_ADMIN'])).toBe(false);
    expect(bolehEskalasi(item(), ['KEPALA_SEKOLAH'])).toBe(false);
  });
});

describe('tampilan', () => {
  it('namaPelapor menyembunyikan identitas pengaduan anonim', () => {
    expect(namaPelapor(item({ is_anonim: true, nama_pelapor: null }))).toBe('Anonim');
    expect(namaPelapor(item())).toBe('Budi');
    expect(namaPelapor(item({ nama_pelapor: null }))).toBe('-');
  });

  it('labelJenis menampilkan teks bebas apa adanya', () => {
    expect(labelJenis('PERUNDUNGAN')).toBe('Perundungan');
    expect(labelJenis('Kantin')).toBe('Kantin');
  });

  it('sudahTuntas untuk SELESAI dan DITUTUP', () => {
    expect(sudahTuntas(item({ status: 'SELESAI' }))).toBe(true);
    expect(sudahTuntas(item({ status: 'DITUTUP' }))).toBe(true);
    expect(sudahTuntas(item({ status: 'DIPROSES' }))).toBe(false);
  });

  it('urutkanRespon menaik menurut waktu tanpa mengubah array asal', () => {
    const r = (id: string, created_at: string): PengaduanResponItem => ({
      id, id_pengaduan: 'p-1', id_responder: 'u-9', nama_responder: 'BK', isi_respon: 'x', tipe_respon: 'BALASAN', created_at,
    });
    const asal = [r('b', '2026-11-21T00:00:00.000Z'), r('a', '2026-11-20T00:00:00.000Z')];
    expect(urutkanRespon(asal).map((x) => x.id)).toEqual(['a', 'b']);
    expect(asal.map((x) => x.id)).toEqual(['b', 'a']);
  });
});
