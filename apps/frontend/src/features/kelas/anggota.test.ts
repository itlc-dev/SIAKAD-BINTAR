import type { AnggotaRombel } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { alasanTidakBolehUbah, bodyPenempatan, keEntri, nomorBerikut, periksaAnggota, ringkasPerubahan, type Entri } from './anggota';

const anggota = (id: string, nomor: number | null): AnggotaRombel => ({
  id_penempatan: `p-${id}`, id_siswa: id, nisn: id === 'c' ? null : `31000000${id.charCodeAt(0)}`, nis: `24${id}`, nama_lengkap: `Siswa ${id}`,
  jenis_kelamin: 'L', status_siswa: 'AKTIF', nomor_urut: nomor, status_penempatan: 'AKTIF',
});
const AWAL = [anggota('a', 1), anggota('b', 2), anggota('c', null)];
const entri = (n: string, nomor: string): Entri => ({ id: n, nis: n, nisn: '', nama_lengkap: n, jenis_kelamin: 'L', nomor_urut: nomor });

describe('keEntri (BUG-004)', () => {
  it('semua anggota AKTIF dari GET /rombel/:id/siswa menjadi isi awal mode ubah', () => {
    const e = AWAL.map(keEntri);
    expect(e.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(e.map((x) => x.nomor_urut)).toEqual(['1', '2', '']);
    expect(e[2]?.nisn).toBe('');
  });
});

describe('bodyPenempatan (BUG-004)', () => {
  it('nomor urut kosong tidak dikirim: backend mempertahankan nomor lama', () => {
    expect(bodyPenempatan(AWAL.map(keEntri))).toEqual({
      siswa: [{ id_siswa: 'a', nomor_urut: 1 }, { id_siswa: 'b', nomor_urut: 2 }, { id_siswa: 'c' }],
    });
  });

  it('hanya field PenempatanItemDto', () => {
    for (const s of bodyPenempatan([entri('x', '5')]).siswa) expect(Object.keys(s).every((k) => ['id_siswa', 'nomor_urut'].includes(k))).toBe(true);
  });
});

describe('periksaAnggota', () => {
  it('lolos untuk daftar sah, termasuk nomor urut kosong', () => {
    expect(periksaAnggota([entri('a', '1'), entri('b', ''), entri('c', '')], 30)).toBeNull();
  });
  it('menolak nomor ganda, bukan bilangan bulat positif, dan melebihi kapasitas', () => {
    expect(periksaAnggota([entri('a', '1'), entri('b', '1')], null)).toMatch(/tidak boleh sama/);
    expect(periksaAnggota([entri('a', '0')], null)).toMatch(/1 sampai 1000/);
    expect(periksaAnggota([entri('a', '1,5')], null)).toMatch(/1 sampai 1000/);
    expect(periksaAnggota([entri('a', '1001')], null)).toMatch(/1 sampai 1000/);
    expect(periksaAnggota([entri('a', '1'), entri('b', '2')], 1)).toMatch(/kapasitas/);
  });
});

describe('ringkasPerubahan (BUG-004)', () => {
  it('menghitung siswa yang dikeluarkan dan ditambah', () => {
    expect(ringkasPerubahan(AWAL, [entri('a', '1'), entri('z', '2')])).toEqual({ dikeluarkan: 2, ditambah: 1 });
    expect(ringkasPerubahan(AWAL, AWAL.map(keEntri))).toEqual({ dikeluarkan: 0, ditambah: 0 });
  });
  it('daftar kosong mengeluarkan semua anggota (alasan konfirmasi sebelum simpan)', () => {
    expect(ringkasPerubahan(AWAL, []).dikeluarkan).toBe(3);
  });
});

describe('alasanTidakBolehUbah (BUG-004)', () => {
  const dasar = { memuat: false, galat: false, jumlahAnggota: 3, jumlahRombel: 3 };
  it('boleh bila daftar termuat dan konsisten dengan jumlah rombel', () => {
    expect(alasanTidakBolehUbah(dasar)).toBeNull();
    expect(alasanTidakBolehUbah({ ...dasar, jumlahAnggota: 0, jumlahRombel: 0 })).toBeNull();
  });
  it('ditahan saat memuat, gagal dimuat, atau daftar kosong padahal rombel berisi siswa', () => {
    expect(alasanTidakBolehUbah({ ...dasar, memuat: true })).toMatch(/dimuat/);
    expect(alasanTidakBolehUbah({ ...dasar, galat: true })).toMatch(/gagal dimuat/);
    expect(alasanTidakBolehUbah({ ...dasar, jumlahAnggota: 0 })).toMatch(/mengeluarkan semua siswa/);
  });
});

describe('nomorBerikut', () => {
  it('nomor terbesar + 1, mulai dari 1 untuk daftar kosong', () => {
    expect(nomorBerikut([])).toBe(1);
    expect(nomorBerikut([entri('a', '4'), entri('b', ''), entri('c', '2')])).toBe(5);
  });
});
