import type { JadwalPelajaran, SlotJam } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { bebanPengampu, daftarHari, petaSel, rentangJam, sedangBerlangsung, sekarangWib, susunGrid } from './grid';

const slot = (hari: number, jam_ke: number, jam_mulai: string, jam_selesai: string, jenis: SlotJam['jenis'] = 'PELAJARAN'): SlotJam => ({
  id: `s-${hari}-${jam_ke}`, hari: hari as SlotJam['hari'], jam_ke, jam_mulai, jam_selesai, jenis, id_semester: 'sem', dipakai: 0,
});
const jadwal = (s: SlotJam, o: Partial<JadwalPelajaran> = {}): JadwalPelajaran => ({
  id: `j-${s.id}`, id_semester: 'sem', id_pengampu: 'pm-1', id_guru: 'g-1', id_rombel: 'r-1', id_slot_jam: s.id, id_ruangan: null,
  hari: s.hari, jam_ke: s.jam_ke, jam_mulai: s.jam_mulai, jam_selesai: s.jam_selesai, kode_mapel: 'MTK', nama_mapel: 'Matematika',
  nama_guru: 'Bu Ani', nama_rombel: '7A', nama_ruangan: null, ...o,
});

const SLOT = [
  slot(5, 1, '07:00', '07:40'), slot(1, 2, '07:40', '08:20'), slot(1, 1, '07:00', '07:40'),
  slot(1, 3, '08:20', '08:40', 'ISTIRAHAT'), slot(5, 3, '08:20', '08:40', 'ISTIRAHAT'), slot(1, 4, '08:40', '09:20'),
];

describe('susunGrid', () => {
  it('hari tanpa slot tidak tampil; baris urut jam_ke; baris istirahat ditandai', () => {
    const g = susunGrid(SLOT);
    expect(g.hari).toEqual([1, 5]);
    expect(g.baris.map((b) => b.jam_ke)).toEqual([1, 2, 3, 4]);
    expect(g.baris.find((b) => b.jam_ke === 3)?.istirahat).toBe(true);
    expect(g.baris.find((b) => b.jam_ke === 2)?.slot[5]).toBeUndefined();
  });
});

describe('daftarHari', () => {
  it('urut jam_ke, istirahat ikut tampil, slot kosong di ujung hari dibuang', () => {
    const isi = [jadwal(SLOT[2]!), jadwal(SLOT[1]!)];
    const d = daftarHari(SLOT, isi, 1);
    expect(d.map((x) => x.slot.jam_ke)).toEqual([1, 2]);
    expect(daftarHari(SLOT, [...isi, jadwal(SLOT[5]!)], 1).map((x) => [x.slot.jam_ke, x.isi?.nama_mapel ?? x.slot.jenis]))
      .toEqual([[1, 'Matematika'], [2, 'Matematika'], [3, 'ISTIRAHAT'], [4, 'Matematika']]);
    expect(daftarHari(SLOT, [], 2)).toEqual([]);
  });
});

describe('waktu', () => {
  it('sekarangWib memakai zona WIB dan hari ISO (Senin = 1)', () => {
    // Jumat 13-11-2026 23.30 UTC = Sabtu 14-11-2026 06.30 WIB
    expect(sekarangWib(new Date('2026-11-13T23:30:00Z'))).toEqual({ hari: 6, jam: '06:30', tanggal: '2026-11-14' });
    expect(sekarangWib(new Date('2026-11-15T17:00:00Z')).hari).toBe(1);
  });

  it('sedangBerlangsung: batas mulai inklusif, batas selesai eksklusif', () => {
    const j = jadwal(SLOT[2]!);
    expect(sedangBerlangsung(j, { hari: 1, jam: '07:00' })).toBe(true);
    expect(sedangBerlangsung(j, { hari: 1, jam: '07:40' })).toBe(false);
    expect(sedangBerlangsung(j, { hari: 2, jam: '07:10' })).toBe(false);
  });

  it('rentangJam memakai titik', () => expect(rentangJam(SLOT[0]!)).toBe('07.00 - 07.40'));
});

describe('bebanPengampu dan petaSel', () => {
  it('menghitung jam terpasang per pengampu dan statusnya terhadap target', () => {
    const isi = [jadwal(SLOT[2]!), jadwal(SLOT[1]!), jadwal(SLOT[0]!, { id_pengampu: 'pm-2' })];
    const b = bebanPengampu([
      { id: 'pm-1', nama_mapel: 'Matematika', nama_guru: 'Bu Ani', jam_per_minggu: 3 },
      { id: 'pm-2', nama_mapel: 'IPA', nama_guru: 'Pak Budi', jam_per_minggu: 1 },
      { id: 'pm-3', nama_mapel: 'Seni', nama_guru: 'Bu Citra', jam_per_minggu: null },
    ], isi);
    expect(b.map((x) => [x.id_pengampu, x.terpasang, x.status])).toEqual([['pm-1', 2, 'kurang'], ['pm-2', 1, 'pas'], ['pm-3', 0, 'tanpa-target']]);
    expect(petaSel(isi).get('s-1-2')?.id).toBe('j-s-1-2');
  });
});
