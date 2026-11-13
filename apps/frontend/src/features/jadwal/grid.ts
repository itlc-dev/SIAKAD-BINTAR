import { HARI_NAMA, type Hari, type JadwalPelajaran, type SlotJam } from '@siakad/shared-types';

/**
 * Logika murni grid jadwal (ADM-40, ADM-41, ADM-44, SO-10). Tidak membaca `window` atau `location` supaya bisa diuji Vitest.
 * Grid = hari (kolom) × jam ke (baris). Hari tanpa slot tidak tampil (ADM-40 "Bukan hari sekolah").
 */

export interface BarisGrid {
  jam_ke: number;
  /** Slot per hari pada jam ke ini; tidak ada = hari itu tidak punya jam ke ini (mis. Jumat lebih pendek). */
  slot: Partial<Record<Hari, SlotJam>>;
  /** Baris istirahat: semua slot yang ada pada jam ke ini berjenis ISTIRAHAT. */
  istirahat: boolean;
}

export interface Grid {
  hari: Hari[];
  baris: BarisGrid[];
}

/** Menyusun kerangka grid dari daftar slot (urutan masukan bebas). */
export function susunGrid(slot: SlotJam[]): Grid {
  const hari = [...new Set(slot.map((s) => s.hari))].sort((a, b) => a - b);
  const perJam = new Map<number, BarisGrid>();
  for (const s of slot) {
    const b = perJam.get(s.jam_ke) ?? { jam_ke: s.jam_ke, slot: {}, istirahat: true };
    b.slot[s.hari] = s;
    if (s.jenis !== 'ISTIRAHAT') b.istirahat = false;
    perJam.set(s.jam_ke, b);
  }
  return { hari, baris: [...perJam.values()].sort((a, b) => a.jam_ke - b.jam_ke) };
}

/** Peta id slot → isi jadwal (satu sel satu jadwal dalam satu sudut pandang: rombel, guru, atau ruang). */
export function petaSel(jadwal: JadwalPelajaran[]): Map<string, JadwalPelajaran> {
  return new Map(jadwal.map((j) => [j.id_slot_jam, j]));
}

export const namaHari = (h: number): string => HARI_NAMA[h as Hari] ?? `Hari ${h}`;

/** `07:00` → `07.00` (gaya penulisan jam Indonesia di layar). */
export const tampilJam = (jam: string): string => jam.replace(':', '.');
export const rentangJam = (s: Pick<SlotJam, 'jam_mulai' | 'jam_selesai'>): string => `${tampilJam(s.jam_mulai)} - ${tampilJam(s.jam_selesai)}`;

/** Hari dan jam sekarang menurut WIB. `hari` 1 = Senin ... 7 = Minggu (ISO). */
export function sekarangWib(sekarang = new Date()): { hari: number; jam: string; tanggal: string } {
  const wib = new Date(sekarang.getTime() + 7 * 3_600_000);
  const iso = wib.toISOString();
  return { hari: ((wib.getUTCDay() + 6) % 7) + 1, jam: iso.slice(11, 16), tanggal: iso.slice(0, 10) };
}

/** Pelajaran sedang berlangsung: hari sama dan jam_mulai <= jam < jam_selesai. */
export function sedangBerlangsung(j: Pick<JadwalPelajaran, 'hari' | 'jam_mulai' | 'jam_selesai'>, kini: { hari: number; jam: string }): boolean {
  return j.hari === kini.hari && j.jam_mulai <= kini.jam && kini.jam < j.jam_selesai;
}

/** Daftar satu hari untuk tampilan HP (SO-10) dan bagian "Hari ini" (ADM-44): slot urut jam_ke beserta isinya. */
export function daftarHari(slot: SlotJam[], jadwal: JadwalPelajaran[], hari: number): { slot: SlotJam; isi: JadwalPelajaran | null }[] {
  const sel = petaSel(jadwal);
  return slot
    .filter((s) => s.hari === hari)
    .sort((a, b) => a.jam_ke - b.jam_ke)
    .map((s) => ({ slot: s, isi: sel.get(s.id) ?? null }))
    // Slot kosong dan istirahat di ujung hari tidak ditampilkan; yang di tengah tetap tampil (istirahat sebagai pemisah).
    .filter((x, i, semua) => x.isi !== null || semua.slice(i + 1).some((y) => y.isi !== null));
}

export interface BebanPengampu {
  id_pengampu: string;
  label: string;
  terpasang: number;
  target: number | null;
  /** kurang = kuning, lebih = merah (ADM-41), pas = hijau, tanpa target = abu. */
  status: 'kurang' | 'pas' | 'lebih' | 'tanpa-target';
}

/** Panel beban jam ADM-41, dihitung dari grid rombel (pengganti GET /jadwal/ringkasan yang belum dibuat). */
export function bebanPengampu(
  pengampu: { id: string; nama_mapel: string; nama_guru: string; jam_per_minggu?: number | null }[],
  jadwal: JadwalPelajaran[],
): BebanPengampu[] {
  const hitung = new Map<string, number>();
  for (const j of jadwal) hitung.set(j.id_pengampu, (hitung.get(j.id_pengampu) ?? 0) + 1);
  return pengampu.map((p) => {
    const terpasang = hitung.get(p.id) ?? 0;
    const target = p.jam_per_minggu ?? null;
    const status = target === null ? 'tanpa-target' : terpasang < target ? 'kurang' : terpasang > target ? 'lebih' : 'pas';
    return { id_pengampu: p.id, label: `${p.nama_mapel} · ${p.nama_guru}`, terpasang, target, status };
  });
}
