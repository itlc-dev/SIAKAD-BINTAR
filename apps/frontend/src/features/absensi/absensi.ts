import type { AbsensiHarianBaris, RekapAbsensi, SimpanAbsensiItem, StatusKehadiran } from '@siakad/shared-types';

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
