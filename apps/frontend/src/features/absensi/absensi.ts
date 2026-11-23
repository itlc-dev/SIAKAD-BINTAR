import {
  HARI_NAMA, type AbsensiHarianBaris, type AbsensiMapelBaris, type Hari, type RekapAbsensi, type SimpanAbsensiItem, type SimpanAbsensiMapelItem,
  type SlotJam, type StatusKehadiran,
} from '@siakad/shared-types';

/**
 * Logika murni ADM-25 dan ADM-26 (tanpa React, tanpa `window`). Isian lokal = peta id_siswa → status + keterangan.
 * "Belum diisi" berbeda dari HADIR: baris yang tidak disentuh tidak pernah dikirim (ADM-25).
 */
export interface Isian {
  status: StatusKehadiran | null;
  keterangan: string;
}
export type PetaIsian = Record<string, Isian>;

export const LABEL_STATUS: Record<StatusKehadiran, { singkat: string; warna: 'success' | 'warning' | 'info' | 'danger' }> = {
  HADIR: { singkat: 'H', warna: 'success' },
  SAKIT: { singkat: 'S', warna: 'warning' },
  IZIN: { singkat: 'I', warna: 'info' },
  ALPHA: { singkat: 'A', warna: 'danger' },
};

export const dariServer = (baris: AbsensiHarianBaris[]): PetaIsian =>
  Object.fromEntries(baris.map((b) => [b.id_siswa, { status: b.status_kehadiran, keterangan: b.keterangan ?? '' }]));

/** "Tandai semua hadir": hanya baris yang belum diisi; pilihan yang sudah ada tidak ditimpa. */
export function tandaiSemuaHadir(isian: PetaIsian): PetaIsian {
  return Object.fromEntries(Object.entries(isian).map(([id, x]) => [id, x.status ? x : { ...x, status: 'HADIR' as const }]));
}

export function ringkasan(isian: PetaIsian): Record<StatusKehadiran, number> & { belum: number } {
  const r = { HADIR: 0, SAKIT: 0, IZIN: 0, ALPHA: 0, belum: 0 };
  for (const x of Object.values(isian)) {
    if (x.status) r[x.status]++;
    else r.belum++;
  }
  return r;
}

/** Body PUT: hanya baris berstatus. Keterangan kosong dikirim null. */
export function keBody(isian: PetaIsian): SimpanAbsensiItem[] {
  return Object.entries(isian)
    .filter(([, x]) => x.status !== null)
    .map(([id_siswa, x]) => ({ id_siswa, status_kehadiran: x.status as StatusKehadiran, keterangan: x.keterangan.trim() || null }));
}

/** Baris yang berubah dibanding data server (untuk peringatan perubahan belum disimpan). */
export function jumlahBerubah(isian: PetaIsian, server: AbsensiHarianBaris[]): number {
  return server.filter((b) => {
    const x = isian[b.id_siswa];
    return x !== undefined && (x.status !== b.status_kehadiran || x.keterangan.trim() !== (b.keterangan ?? ''));
  }).length;
}

/** Selisih hari (tanggal - hariIni), keduanya `YYYY-MM-DD`. Negatif = lampau. */
export const selisihHari = (tanggal: string, hariIni: string): number =>
  Math.round((Date.parse(`${tanggal}T00:00:00Z`) - Date.parse(`${hariIni}T00:00:00Z`)) / 86_400_000);

/** ADM-26: urut alpha terbanyak lalu nama; ambang sorot kehadiran (usulan 80%). */
export const AMBANG_KEHADIRAN = 80;
export const urutRekap = (data: RekapAbsensi[]): RekapAbsensi[] =>
  [...data].sort((a, b) => b.total_alpha - a.total_alpha || a.nama_lengkap.localeCompare(b.nama_lengkap));
export const perluPerhatian = (r: RekapAbsensi): boolean => r.persentase_kehadiran < AMBANG_KEHADIRAN;

/** Bukti sakit/izin (POST /absensi/:id/bukti): sama dengan batas server (StorageService). */
export const MAKS_BYTE_BUKTI = 10 * 1024 * 1024;
export const TIPE_BUKTI = ['application/pdf', 'image/jpeg', 'image/png'] as const;

/** Bukti hanya untuk catatan SAKIT atau IZIN yang SUDAH tersimpan di server dan tidak sedang diubah di layar. */
export function bolehBukti(b: AbsensiHarianBaris, isian: PetaIsian): boolean {
  if (b.id === null || (b.status_kehadiran !== 'SAKIT' && b.status_kehadiran !== 'IZIN')) return false;
  const x = isian[b.id_siswa];
  return x === undefined || x.status === b.status_kehadiran;
}

/** Pesan galat bila berkas tidak layak diunggah, null bila layak. Server tetap memeriksa isi (magic bytes). */
export function periksaBerkasBukti(berkas: { type: string; size: number }): string | null {
  if (!(TIPE_BUKTI as readonly string[]).includes(berkas.type)) return 'Berkas harus PDF, JPEG, atau PNG';
  if (berkas.size === 0) return 'Berkas kosong';
  if (berkas.size > MAKS_BYTE_BUKTI) return 'Ukuran berkas melebihi 10 MB';
  return null;
}

// ─── Buku mapel (ADM-54, KEP-25) ────────────────────────────────────────────────────────────────
// Isian sama dengan buku harian (status + teks); teksnya berisi `alasan`. Belum diisi tetap berbeda dari HADIR.

export const dariServerMapel = (baris: AbsensiMapelBaris[]): PetaIsian =>
  Object.fromEntries(baris.map((b) => [b.id_siswa, { status: b.status_kehadiran, keterangan: b.alasan ?? '' }]));

/** Body PUT /absensi/mapel: hanya baris berstatus. Alasan kosong dikirim null. */
export function keBodyMapel(isian: PetaIsian): SimpanAbsensiMapelItem[] {
  return Object.entries(isian)
    .filter(([, x]) => x.status !== null)
    .map(([id_siswa, x]) => ({ id_siswa, status_kehadiran: x.status as StatusKehadiran, alasan: x.keterangan.trim() || null }));
}

export function jumlahBerubahMapel(isian: PetaIsian, server: AbsensiMapelBaris[]): number {
  return server.filter((b) => {
    const x = isian[b.id_siswa];
    return x !== undefined && (x.status !== b.status_kehadiran || x.keterangan.trim() !== (b.alasan ?? ''));
  }).length;
}

/** "Jam ke-3 (09:00-09:40)". */
export const labelJam = (s: { jam_ke: number; jam_mulai: string; jam_selesai: string }): string =>
  `Jam ke-${s.jam_ke} (${s.jam_mulai}-${s.jam_selesai})`;

/** Warna lencana kemajuan pengisian satu jam pelajaran: belum sama sekali, sebagian, lengkap. */
export function warnaTerisi(terisi: number, peserta: number): 'secondary' | 'warning' | 'success' {
  if (terisi === 0) return 'secondary';
  return terisi >= peserta ? 'success' : 'warning';
}

// ─── Salin dari absensi harian (ADM-54, KEP-25) ─────────────────────────────────────────────────
// `status_harian` datang dari server (hanya status). Menyalin hanya mengisi FORM di klien; baru menjadi data mapel saat guru menyimpan.

/** Baris yang masih bisa diisi dari absensi harian: belum punya status di isian dan harian sudah diisi. */
export const jumlahBisaDisalin = (isian: PetaIsian, baris: AbsensiMapelBaris[]): number =>
  baris.filter((b) => b.status_harian !== null && (isian[b.id_siswa]?.status ?? null) === null).length;

/**
 * "Salin dari Absensi Harian": hanya baris yang belum diisi (di server maupun di layar) dan yang harian-nya sudah ada. Pilihan yang
 * sudah ada tidak ditimpa, belum diisi di harian tetap belum diisi (bukan hadir), dan alasan tidak disalin (keterangan harian
 * bukan alasan untuk jam pelajaran ini).
 */
export function salinDariHarian(isian: PetaIsian, baris: AbsensiMapelBaris[]): PetaIsian {
  const hasil: PetaIsian = { ...isian };
  for (const b of baris) {
    const x = hasil[b.id_siswa] ?? { status: null, keterangan: '' };
    if (x.status === null && b.status_harian !== null) hasil[b.id_siswa] = { ...x, status: b.status_harian };
  }
  return hasil;
}

/** Isian mapel berstatus yang berbeda dari absensi harian. Harian atau isian kosong = bukan beda. */
export const bedaDariHarian = (b: AbsensiMapelBaris, isian: PetaIsian): boolean => {
  const s = isian[b.id_siswa]?.status ?? null;
  return s !== null && b.status_harian !== null && s !== b.status_harian;
};

export const jumlahBedaHarian = (isian: PetaIsian, baris: AbsensiMapelBaris[]): number => baris.filter((b) => bedaDariHarian(b, isian)).length;

/** Harian tanggal itu belum diisi sama sekali (wali kelas atau sekretaris belum menyimpan). */
export const harianBelumDiisi = (baris: AbsensiMapelBaris[]): boolean => baris.length > 0 && baris.every((b) => b.status_harian === null);

/** Baris yang belum punya catatan mapel (dipakai "Semua Hadir" di daftar jam: hanya yang kosong, tidak menimpa). */
export const barisKosongMapel = (baris: AbsensiMapelBaris[]): AbsensiMapelBaris[] => baris.filter((b) => b.status_kehadiran === null);

/** Body PUT untuk "Semua Hadir": hanya baris yang belum diisi, semuanya HADIR tanpa alasan. */
export const bodySemuaHadir = (baris: AbsensiMapelBaris[]): SimpanAbsensiMapelItem[] =>
  barisKosongMapel(baris).map((b) => ({ id_siswa: b.id_siswa, status_kehadiran: 'HADIR' as const, alasan: null }));

// ─── Penjaga hari libur (BUG-118) & ringkasan presensi siswa (BUG-092) ──────────────────────────

/** Hari ISO untuk tanggal `YYYY-MM-DD`: 1 = Senin ... 7 = Minggu. */
export function hariIsoTanggal(tanggal: string): number {
  const d = new Date(`${tanggal}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Alasan presensi tidak bisa diisi (Minggu atau hari tanpa jam pelajaran); null jika hari sekolah. */
export function alasanHariLibur(tanggal: string, slot: Pick<SlotJam, 'hari' | 'jenis'>[] | undefined): string | null {
  const hari = hariIsoTanggal(tanggal);
  if (hari === 7) return 'Hari Minggu bukan hari sekolah. Presensi tidak bisa diisi pada hari Minggu.';
  if (slot !== undefined && !slot.some((s) => s.hari === hari && s.jenis === 'PELAJARAN')) {
    return `Tidak ada jam pelajaran pada hari ${HARI_NAMA[hari as Hari] ?? tanggal}. Presensi tidak bisa diisi.`;
  }
  return null;
}

export interface RingkasanPresensiSiswa {
  hadir: number;
  sakit: number;
  izin: number;
  alpha: number;
  hariEfektif: number;
  persentase: number;
}

/** Menggabungkan rekap bulanan siswa (bisa > 1 baris jika siswa pindah rombel pada bulan yang sama). */
export function ringkasRekapSiswa(data: RekapAbsensi[]): RingkasanPresensiSiswa | null {
  if (data.length === 0) return null;
  let hadir = 0;
  let sakit = 0;
  let izin = 0;
  let alpha = 0;
  let hariEfektif = 0;
  for (const r of data) {
    hadir += r.total_hadir;
    sakit += r.total_sakit;
    izin += r.total_izin;
    alpha += r.total_alpha;
    hariEfektif += r.total_hari_efektif;
  }
  const persentase = hariEfektif > 0 ? Math.round((hadir / hariEfektif) * 10000) / 100 : 0;
  return { hadir, sakit, izin, alpha, hariEfektif, persentase };
}
