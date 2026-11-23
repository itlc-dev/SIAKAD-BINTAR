import type { JadwalPelajaran } from '@siakad/shared-types';
import { namaHari, sedangBerlangsung, tampilJam } from './grid';

/** Selisih menit antara dua jam `HH:MM`. Mengembalikan 0 bila format tidak valid atau selesai <= mulai. */
export function durasiMenit(mulai: string, selesai: string): number {
  const m = /^(\d{2}):(\d{2})$/.exec(mulai);
  const s = /^(\d{2}):(\d{2})$/.exec(selesai);
  if (!m || !s) return 0;
  const awal = Number(m[1]) * 60 + Number(m[2]);
  const akhir = Number(s[1]) * 60 + Number(s[2]);
  return akhir > awal ? akhir - awal : 0;
}

export interface JamBerikutnya {
  berlangsung: boolean;
  hariSama: boolean;
  jadwal: JadwalPelajaran;
}

export interface RingkasanMengajar {
  berikutnya: JamBerikutnya | null;
  jamHariIni: number;
  menitHariIni: number;
  jamMinggu: number;
  menitMinggu: number;
  jumlahMapel: number;
  jumlahRombel: number;
}

/**
 * Mencari jadwal yang sedang berlangsung, atau jam mengajar paling dekat sesudah `kini` (hari ini dulu, lalu hari berikutnya dalam sepekan).
 */
export function cariJamBerikutnya(jadwal: readonly JadwalPelajaran[], kini: { hari: number; jam: string }): JamBerikutnya | null {
  if (jadwal.length === 0) return null;
  const aktif = jadwal.find((j) => sedangBerlangsung(j, kini));
  if (aktif) return { berlangsung: true, hariSama: true, jadwal: aktif };

  const hariIni = jadwal
    .filter((j) => j.hari === kini.hari && j.jam_mulai > kini.jam)
    .sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai) || a.jam_ke - b.jam_ke);
  if (hariIni[0]) return { berlangsung: false, hariSama: true, jadwal: hariIni[0] };

  // Hari berikutnya dalam siklus 7 hari (Minggu = 7 → Senin selisih 1; hari yang sama tetapi sudah lewat → selisih 7).
  const urut = [...jadwal].sort((a, b) => {
    const da = ((a.hari - kini.hari + 7) % 7) || 7;
    const db = ((b.hari - kini.hari + 7) % 7) || 7;
    return da - db || a.jam_mulai.localeCompare(b.jam_mulai) || a.jam_ke - b.jam_ke;
  });
  const pertama = urut[0];
  return pertama ? { berlangsung: false, hariSama: false, jadwal: pertama } : null;
}

/** Ringkasan jam mengajar guru dari respons `GET /jadwal/saya` (PRM-20, tanpa endpoint baru). */
export function ringkasanMengajar(jadwal: readonly JadwalPelajaran[], kini: { hari: number; jam: string }): RingkasanMengajar {
  const hariIni = jadwal.filter((j) => j.hari === kini.hari);
  const menitHariIni = hariIni.reduce((acc, j) => acc + durasiMenit(j.jam_mulai, j.jam_selesai), 0);
  const menitMinggu = jadwal.reduce((acc, j) => acc + durasiMenit(j.jam_mulai, j.jam_selesai), 0);
  const mapel = new Set(jadwal.map((j) => j.kode_mapel));
  const rombel = new Set(jadwal.map((j) => j.id_rombel));
  return {
    berikutnya: cariJamBerikutnya(jadwal, kini),
    jamHariIni: hariIni.length,
    menitHariIni,
    jamMinggu: jadwal.length,
    menitMinggu,
    jumlahMapel: mapel.size,
    jumlahRombel: rombel.size,
  };
}

/** Teks ringkas kartu "Jam berikutnya" untuk StatCard. */
export function tampilanJamBerikutnya(b: JamBerikutnya | null): { label: string; nilai: string; satuan?: string; warna: 'success' | 'info' } {
  if (!b) return { label: 'Jam berikutnya', nilai: '-', satuan: 'Belum ada jadwal', warna: 'info' };
  const j = b.jadwal;
  const waktu = b.hariSama ? tampilJam(j.jam_mulai) : `${namaHari(j.hari)} ${tampilJam(j.jam_mulai)}`;
  return {
    label: b.berlangsung ? 'Sedang mengajar' : 'Jam berikutnya',
    nilai: waktu,
    satuan: `${j.nama_rombel} · ${j.nama_mapel}`,
    warna: b.berlangsung ? 'success' : 'info',
  };
}
