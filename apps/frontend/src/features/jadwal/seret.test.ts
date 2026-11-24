import type { JadwalPelajaran, SlotJam } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import { AMBANG_SERET_PX, evaluasiTujuanSeret, gabungJadwalTerkait, melewatiAmbangSeret, posisiGhost } from './seret';

const buatSlot = (id: string, hari: 1 | 2 | 3 | 4 | 5 | 6 = 1, jamKe = 1, jenis: 'PELAJARAN' | 'ISTIRAHAT' = 'PELAJARAN'): SlotJam => ({
  id,
  id_semester: 'sem-1',
  hari,
  jam_ke: jamKe,
  jam_mulai: '07:00',
  jam_selesai: '07:40',
  jenis,
  dipakai: 0,
});

const buatJadwal = (patch: Partial<JadwalPelajaran> & { id: string; id_slot_jam: string }): JadwalPelajaran => ({
  id_semester: 'sem-1',
  id_pengampu: `p-${patch.id}`,
  id_guru: 'g-1',
  id_rombel: 'r-7a',
  id_ruangan: 'ruang-7a',
  hari: 1,
  jam_ke: 1,
  jam_mulai: '07:00',
  jam_selesai: '07:40',
  kode_mapel: 'MTK',
  nama_mapel: 'Matematika',
  nama_guru: 'Bu Ani',
  nama_rombel: '7A',
  nama_ruangan: 'Ruang 7A',
  ...patch,
});

describe('seret jadwal (PRM-12)', () => {
  it('membedakan klik dari seretan memakai ambang jarak pointer', () => {
    expect(melewatiAmbangSeret(0, 0)).toBe(false);
    expect(melewatiAmbangSeret(3, 4)).toBe(false); // 5px < 6px
    expect(melewatiAmbangSeret(AMBANG_SERET_PX, 0)).toBe(true);
    expect(melewatiAmbangSeret(-5, 5)).toBe(true); // ~7.07px >= 6px
  });

  it('menggabungkan jadwal terkait tanpa duplikat menurut id', () => {
    const a = buatJadwal({ id: 'j-1', id_slot_jam: 's-1' });
    const b = buatJadwal({ id: 'j-2', id_slot_jam: 's-2' });
    const hasil = gabungJadwalTerkait([a], [a, b], undefined);
    expect(hasil.map((x) => x.id)).toEqual(['j-1', 'j-2']);
  });

  it('menandai sel asal dan slot istirahat dengan tepat', () => {
    const s1 = buatSlot('s-1', 1, 1);
    const sIst = buatSlot('s-ist', 1, 4, 'ISTIRAHAT');
    const j1 = buatJadwal({ id: 'j-1', id_slot_jam: 's-1' });

    expect(evaluasiTujuanSeret(j1, s1, j1, [j1])).toEqual({ status: 'asal' });
    expect(evaluasiTujuanSeret(j1, sIst, undefined, [j1]).status).toBe('istirahat');
  });

  it('mengizinkan pindah ke sel kosong bila guru dan ruang bebas', () => {
    const s2 = buatSlot('s-2', 1, 2);
    const j1 = buatJadwal({ id: 'j-1', id_slot_jam: 's-1' });
    expect(evaluasiTujuanSeret(j1, s2, undefined, [j1])).toEqual({ status: 'pindah' });
  });

  it('menandai bentrok merah saat pindah ke sel kosong bila guru mengajar di rombel lain', () => {
    const s2 = buatSlot('s-2', 1, 2);
    const j1 = buatJadwal({ id: 'j-1', id_slot_jam: 's-1', id_guru: 'g-1', nama_guru: 'Bu Ani' });
    const lain = buatJadwal({
      id: 'j-lain',
      id_slot_jam: 's-2',
      id_guru: 'g-1',
      id_rombel: 'r-7b',
      id_ruangan: 'ruang-7b',
      nama_rombel: '7B',
      nama_mapel: 'Fisika',
    });

    const hasil = evaluasiTujuanSeret(j1, s2, undefined, [j1, lain]);
    expect(hasil.status).toBe('bentrok');
    expect(hasil.alasan).toContain('Bu Ani');
    expect(hasil.alasan).toContain('7B');
  });

  it('menandai bentrok merah saat pindah ke sel kosong bila ruangan dipakai rombel lain', () => {
    const s2 = buatSlot('s-2', 1, 2);
    const j1 = buatJadwal({ id: 'j-1', id_slot_jam: 's-1', id_guru: 'g-1', id_ruangan: 'lab-ipa', nama_ruangan: 'Lab IPA' });
    const lain = buatJadwal({
      id: 'j-lain',
      id_slot_jam: 's-2',
      id_guru: 'g-2',
      id_rombel: 'r-8a',
      id_ruangan: 'lab-ipa',
      nama_rombel: '8A',
      nama_ruangan: 'Lab IPA',
    });

    const hasil = evaluasiTujuanSeret(j1, s2, undefined, [j1, lain]);
    expect(hasil.status).toBe('bentrok');
    expect(hasil.alasan).toContain('Lab IPA');
    expect(hasil.alasan).toContain('8A');
  });

  it('mengizinkan tukar dua pelajaran di rombel sama termasuk bila guru atau ruang sama', () => {
    const s2 = buatSlot('s-2', 1, 2);
    const j1 = buatJadwal({ id: 'j-1', id_slot_jam: 's-1', id_guru: 'g-1', id_ruangan: 'ruang-7a' });
    const j2Sama = buatJadwal({ id: 'j-2', id_slot_jam: 's-2', id_guru: 'g-1', id_ruangan: 'ruang-7a', nama_mapel: 'Aljabar' });
    const j2Beda = buatJadwal({ id: 'j-3', id_slot_jam: 's-2', id_guru: 'g-2', nama_guru: 'Pak Budi', id_ruangan: 'ruang-7a', nama_mapel: 'IPA' });

    expect(evaluasiTujuanSeret(j1, s2, j2Sama, [j1, j2Sama])).toEqual({ status: 'tukar' });
    expect(evaluasiTujuanSeret(j1, s2, j2Beda, [j1, j2Beda])).toEqual({ status: 'tukar' });
  });

  it('menandai bentrok pada tukar sel bila guru tujuan sibuk di jam asal (arah balik)', () => {
    const s2 = buatSlot('s-2', 1, 2);
    const j1 = buatJadwal({ id: 'j-1', id_slot_jam: 's-1', id_guru: 'g-1', nama_guru: 'Bu Ani' });
    const j2 = buatJadwal({ id: 'j-2', id_slot_jam: 's-2', id_guru: 'g-2', nama_guru: 'Pak Budi', nama_mapel: 'IPA' });
    const budiDiS1 = buatJadwal({
      id: 'j-budi-8a',
      id_slot_jam: 's-1',
      id_guru: 'g-2',
      id_rombel: 'r-8a',
      id_ruangan: 'ruang-8a',
      nama_guru: 'Pak Budi',
      nama_rombel: '8A',
      nama_mapel: 'Biologi',
    });

    const hasil = evaluasiTujuanSeret(j1, s2, j2, [j1, j2, budiDiS1]);
    expect(hasil.status).toBe('bentrok');
    expect(hasil.alasan).toContain('Pak Budi');
    expect(hasil.alasan).toContain('jam asal');
  });

  it('menandai bentrok pada tukar sel bila ruang sumber dipakai rombel lain di jam tujuan', () => {
    const s2 = buatSlot('s-2', 1, 2);
    const j1 = buatJadwal({ id: 'j-1', id_slot_jam: 's-1', id_guru: 'g-1', id_ruangan: 'lab-ipa', nama_ruangan: 'Lab IPA' });
    const j2 = buatJadwal({ id: 'j-2', id_slot_jam: 's-2', id_guru: 'g-2', id_ruangan: 'ruang-7a', nama_ruangan: 'Ruang 7A' });
    const labDiS2 = buatJadwal({
      id: 'j-lab-8b',
      id_slot_jam: 's-2',
      id_guru: 'g-3',
      id_rombel: 'r-8b',
      id_ruangan: 'lab-ipa',
      nama_rombel: '8B',
      nama_ruangan: 'Lab IPA',
    });

    const hasil = evaluasiTujuanSeret(j1, s2, j2, [j1, j2, labDiS2]);
    expect(hasil.status).toBe('bentrok');
    expect(hasil.alasan).toContain('Lab IPA');
    expect(hasil.alasan).toContain('jam tujuan');
  });

  it('menjaga posisi kartu bayangan tidak keluar tepi layar', () => {
    expect(posisiGhost(100, 100, 1280, 720)).toEqual({ left: 114, top: 114 });
    const tepi = posisiGhost(1250, 700, 1280, 720, 236, 92);
    expect(tepi.left).toBeLessThan(1250);
    expect(tepi.top).toBeLessThan(700);
  });
});
