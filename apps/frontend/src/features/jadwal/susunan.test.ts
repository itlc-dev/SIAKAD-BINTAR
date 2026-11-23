import type { SlotJam } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { dariSlot, hapusBaris, keSusunan, periksaSusunan, sisipSesudah, ubahSelesai } from './susunan';

const slot = (jam_ke: number, jam_mulai: string, jam_selesai: string, jenis: SlotJam['jenis'] = 'PELAJARAN', dipakai = 0): SlotJam =>
  ({ id: `s${jam_ke}`, id_semester: 'sem', hari: 1, jam_ke, jam_mulai, jam_selesai, jenis, dipakai });
const hari = () => dariSlot([slot(2, '07:40', '08:20'), slot(1, '07:00', '07:40', 'PELAJARAN', 3), slot(3, '08:20', '08:40', 'ISTIRAHAT'), slot(4, '08:40', '09:20')]);

describe('susunan hari', () => {
  it('dariSlot mengurutkan jam_ke; keSusunan memberi nomor ulang berurutan dan mempertahankan id', () => {
    const b = hari();
    expect(b.map((x) => x.id)).toEqual(['s1', 's2', 's3', 's4']);
    const s = keSusunan([...b.slice(0, 2), { jam_mulai: '08:20', jam_selesai: '08:30', jenis: 'ISTIRAHAT', dipakai: 0 }, ...b.slice(2)]);
    expect(s.map((x) => x.jam_ke)).toEqual([1, 2, 3, 4, 5]);
    expect(s[2]).not.toHaveProperty('id');
    expect(s[3]?.id).toBe('s3');
  });

  it('ubahSelesai memperpanjang istirahat dan menggeser jam sesudahnya (BUG-097)', () => {
    const b = ubahSelesai(hari(), 2, '08:55', true);
    expect(b[2]?.jam_selesai).toBe('08:55');
    expect([b[3]?.jam_mulai, b[3]?.jam_selesai]).toEqual(['08:55', '09:35']);
    expect(b[1]?.jam_selesai).toBe('08:20');
  });

  it('ubahSelesai tanpa geser hanya mengubah satu baris', () => {
    const b = ubahSelesai(hari(), 2, '08:55', false);
    expect(b[3]?.jam_mulai).toBe('08:40');
  });

  it('sisipSesudah menyisipkan istirahat 20 menit dan menggeser sisanya', () => {
    const b = sisipSesudah(hari(), 1, 'ISTIRAHAT', 20);
    expect(b).toHaveLength(5);
    expect([b[2]?.jam_mulai, b[2]?.jam_selesai, b[2]?.jenis]).toEqual(['08:20', '08:40', 'ISTIRAHAT']);
    expect([b[3]?.jam_mulai, b[4]?.jam_selesai]).toEqual(['08:40', '09:40']);
  });

  it('hapusBaris menolak jam yang dipakai jadwal', () => {
    const b = hari();
    expect(hapusBaris(b, 0).galat).toContain('dipakai 3 jadwal');
    expect(hapusBaris(b, 0).baris).toHaveLength(4);
    expect(hapusBaris(b, 3).baris).toHaveLength(3);
  });

  it('periksaSusunan: waktu terbalik dan tumpang tindih ditandai per baris', () => {
    expect(periksaSusunan(hari())).toEqual([]);
    const salah = hari();
    salah[1] = { ...salah[1]!, jam_mulai: '07:30', jam_selesai: '07:20' };
    expect(periksaSusunan(salah).map((g) => g.baris)).toContain(1);
    const tumpang = ubahSelesai(hari(), 0, '07:50', false);
    expect(periksaSusunan(tumpang)).toEqual([{ baris: 1, pesan: 'Mulai sebelum jam ke-1 selesai (07:50)' }]);
  });
});
