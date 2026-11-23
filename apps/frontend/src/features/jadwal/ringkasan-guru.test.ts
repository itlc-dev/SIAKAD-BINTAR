import type { JadwalPelajaran } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { cariJamBerikutnya, durasiMenit, ringkasanMengajar, tampilanJamBerikutnya } from './ringkasan-guru';

const j = (hari: number, jam_ke: number, jam_mulai: string, jam_selesai: string, o: Partial<JadwalPelajaran> = {}): JadwalPelajaran => ({
  id: `j-${hari}-${jam_ke}`, id_semester: 'sem', id_pengampu: 'pm-1', id_guru: 'g-1', id_rombel: 'r-1', id_slot_jam: `s-${hari}-${jam_ke}`,
  id_ruangan: null, hari: hari as JadwalPelajaran['hari'], jam_ke, jam_mulai, jam_selesai, kode_mapel: 'MTK', nama_mapel: 'Matematika',
  nama_guru: 'Bu Ani', nama_rombel: '7A', nama_ruangan: 'R01', ...o,
});

describe('durasiMenit (PRM-20)', () => {
  it('menghitung selisih menit dan mengembalikan 0 bila tidak valid', () => {
    expect(durasiMenit('07:00', '07:45')).toBe(45);
    expect(durasiMenit('10:15', '11:45')).toBe(90);
    expect(durasiMenit('08:00', '07:30')).toBe(0);
    expect(durasiMenit('x', '07:30')).toBe(0);
  });
});

describe('ringkasanMengajar dan cariJamBerikutnya (PRM-20)', () => {
  const daftar = [
    j(1, 1, '07:00', '07:40', { kode_mapel: 'MTK', nama_mapel: 'Matematika', id_rombel: 'r-1', nama_rombel: '7A' }),
    j(1, 2, '07:40', '08:20', { kode_mapel: 'MTK', nama_mapel: 'Matematika', id_rombel: 'r-2', nama_rombel: '7B' }),
    j(3, 1, '08:00', '08:45', { kode_mapel: 'IPA', nama_mapel: 'IPA', id_rombel: 'r-1', nama_rombel: '7A' }),
  ];

  it('menghitung jam hari ini, jam & menit per minggu, serta jumlah mapel & rombel', () => {
    const r = ringkasanMengajar(daftar, { hari: 1, jam: '06:30' });
    expect(r.jamHariIni).toBe(2);
    expect(r.menitHariIni).toBe(80);
    expect(r.jamMinggu).toBe(3);
    expect(r.menitMinggu).toBe(125);
    expect(r.jumlahMapel).toBe(2);
    expect(r.jumlahRombel).toBe(2);
    expect(tampilanJamBerikutnya(r.berikutnya)).toEqual({
      label: 'Jam berikutnya', nilai: '07.00', satuan: '7A · Matematika', warna: 'info',
    });
  });

  it('menandai kelas yang sedang berlangsung', () => {
    const b = cariJamBerikutnya(daftar, { hari: 1, jam: '07:15' });
    expect(b?.berlangsung).toBe(true);
    expect(tampilanJamBerikutnya(b)).toEqual({
      label: 'Sedang mengajar', nilai: '07.00', satuan: '7A · Matematika', warna: 'success',
    });
  });

  it('berpindah ke hari berikutnya bila jam hari ini sudah selesai atau hari Minggu', () => {
    expect(tampilanJamBerikutnya(cariJamBerikutnya(daftar, { hari: 1, jam: '09:00' }))).toMatchObject({
      label: 'Jam berikutnya', nilai: 'Rabu 08.00', satuan: '7A · IPA',
    });
    expect(tampilanJamBerikutnya(cariJamBerikutnya(daftar, { hari: 7, jam: '10:00' }))).toMatchObject({
      label: 'Jam berikutnya', nilai: 'Senin 07.00', satuan: '7A · Matematika',
    });
  });

  it('jadwal kosong menghasilkan nol dan tanda strip', () => {
    const r = ringkasanMengajar([], { hari: 1, jam: '07:00' });
    expect(r).toMatchObject({ berikutnya: null, jamHariIni: 0, menitHariIni: 0, jamMinggu: 0, menitMinggu: 0, jumlahMapel: 0, jumlahRombel: 0 });
    expect(tampilanJamBerikutnya(r.berikutnya)).toMatchObject({ nilai: '-', satuan: 'Belum ada jadwal' });
  });
});
