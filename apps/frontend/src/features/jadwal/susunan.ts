import type { JenisSlot, SlotJam, SlotSusunan } from '@siakad/shared-types';

// Logika murni editor susunan jam bel satu hari (BUG-097). Server tetap penentu (sp_simpan_susunan_hari); modul ini hanya menyusun baris,
// menggeser jam sesudahnya, dan memeriksa susunan sebelum dikirim supaya galat tampil per baris.

export interface BarisSusunan {
  /** Ada = jam lama dipertahankan (id tetap); kosong = jam baru. */
  id?: string;
  jam_mulai: string;
  jam_selesai: string;
  jenis: JenisSlot;
  /** Jumlah jadwal yang memakai jam ini (hanya info; jam terpakai tidak bisa dibuang). */
  dipakai: number;
}

const ke = (hhmm: string): number => {
  const [j, m] = hhmm.split(':').map(Number);
  return (j ?? 0) * 60 + (m ?? 0);
};
const dari = (menit: number): string => {
  const x = Math.max(0, Math.min(24 * 60 - 1, menit));
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};

/** Slot hari itu (urut jam_ke) menjadi baris editor. */
export const dariSlot = (slot: readonly SlotJam[]): BarisSusunan[] =>
  [...slot].sort((a, b) => a.jam_ke - b.jam_ke).map((s) => ({ id: s.id, jam_mulai: s.jam_mulai, jam_selesai: s.jam_selesai, jenis: s.jenis, dipakai: s.dipakai }));

/** Baris editor menjadi body `PUT /jadwal/slot-jam/susunan`: jam_ke mengikuti urutan baris (1, 2, 3, ...). */
export const keSusunan = (baris: readonly BarisSusunan[]): SlotSusunan[] =>
  baris.map((b, i) => ({ ...(b.id ? { id: b.id } : {}), jam_ke: i + 1, jam_mulai: b.jam_mulai, jam_selesai: b.jam_selesai, jenis: b.jenis }));

/**
 * Mengubah jam selesai baris `i`. Bila `geser`, semua baris sesudahnya ikut bergeser sebesar selisihnya (durasi tiap jam tetap), sehingga
 * memperpanjang istirahat atau memperpendek satu jam tidak memaksa admin mengedit jam sesudahnya satu per satu.
 */
export function ubahSelesai(baris: readonly BarisSusunan[], i: number, selesaiBaru: string, geser: boolean): BarisSusunan[] {
  const lama = baris[i];
  if (!lama) return [...baris];
  const selisih = ke(selesaiBaru) - ke(lama.jam_selesai);
  return baris.map((b, k) => {
    if (k === i) return { ...b, jam_selesai: selesaiBaru };
    if (geser && k > i && selisih !== 0) return { ...b, jam_mulai: dari(ke(b.jam_mulai) + selisih), jam_selesai: dari(ke(b.jam_selesai) + selisih) };
    return b;
  });
}

/** Menyisipkan baris baru tepat sesudah baris `i` (atau di akhir bila `i` = -1 atau di luar). Jam sesudahnya bergeser sebesar durasi baru. */
export function sisipSesudah(baris: readonly BarisSusunan[], i: number, jenis: JenisSlot, durasiMenit: number): BarisSusunan[] {
  const patokan = baris[i] ?? baris[baris.length - 1];
  const mulai = patokan ? ke(patokan.jam_selesai) : ke('07:00');
  const baru: BarisSusunan = { jam_mulai: dari(mulai), jam_selesai: dari(mulai + durasiMenit), jenis, dipakai: 0 };
  const idx = baris[i] ? i + 1 : baris.length;
  return [
    ...baris.slice(0, idx),
    baru,
    ...baris.slice(idx).map((b) => ({ ...b, jam_mulai: dari(ke(b.jam_mulai) + durasiMenit), jam_selesai: dari(ke(b.jam_selesai) + durasiMenit) })),
  ];
}

/** Menghapus baris `i`. Jam yang dipakai jadwal tidak bisa dibuang (server menolak), jadi ditahan di sini. */
export function hapusBaris(baris: readonly BarisSusunan[], i: number): { baris: BarisSusunan[]; galat: string | null } {
  const b = baris[i];
  if (!b) return { baris: [...baris], galat: null };
  if (b.dipakai > 0) return { baris: [...baris], galat: `Jam ke-${i + 1} dipakai ${b.dipakai} jadwal. Kosongkan jadwalnya dulu` };
  return { baris: baris.filter((_, k) => k !== i), galat: null };
}

/** Galat per baris (indeks → pesan). Kosong = boleh disimpan. Memeriksa waktu terbalik, tumpang tindih, dan urutan menurun. */
export function periksaSusunan(baris: readonly BarisSusunan[]): { baris: number; pesan: string }[] {
  const g: { baris: number; pesan: string }[] = [];
  baris.forEach((b, i) => {
    if (!b.jam_mulai || !b.jam_selesai) g.push({ baris: i, pesan: 'Jam mulai dan selesai wajib diisi' });
    else if (ke(b.jam_selesai) <= ke(b.jam_mulai)) g.push({ baris: i, pesan: 'Jam selesai harus setelah jam mulai' });
    if (i > 0) {
      const sebelum = baris[i - 1];
      if (sebelum && b.jam_mulai && sebelum.jam_selesai && ke(b.jam_mulai) < ke(sebelum.jam_selesai)) {
        g.push({ baris: i, pesan: `Mulai sebelum jam ke-${i} selesai (${sebelum.jam_selesai})` });
      }
    }
  });
  return g;
}

/** Ringkasan satu baris untuk label ("07:00-07:40"). */
export const rentang = (b: Pick<BarisSusunan, 'jam_mulai' | 'jam_selesai'>): string => `${b.jam_mulai}-${b.jam_selesai}`;
