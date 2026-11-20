import { HARI_DISPENSASI_LIST, type DispensasiRequest, type HariDispensasi, type StatusKartu } from '@siakad/shared-types';
import { tanggalIndonesia } from '../../lib/format';

// Logika murni KSR-03 (dispensasi kartu ujian) dan KSR-09 (riwayat). Keputusan tim 2026-11-19: lama dispensasi dipilih 1 sampai 7 hari,
// sesudah itu diperpanjang dengan dispensasi baru. Server tetap penentu batas (`hitungBatasDispensasi` di backend memakai aturan yang sama).

export { HARI_DISPENSASI_LIST };

const WIB_MS = 7 * 60 * 60 * 1000;

/** Tanggal kalender WIB (`YYYY-MM-DD`) dari satu instan. */
export function tanggalWib(t: Date): string {
  return new Date(t.getTime() + WIB_MS).toISOString().slice(0, 10);
}

/** Tambah hari pada tanggal kalender `YYYY-MM-DD`. */
function tambahHari(tgl: string, n: number): string {
  const [y, m, d] = tgl.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export interface PilihanHari {
  hari: HariDispensasi;
  /** Hari terakhir berlaku (inklusif, sampai 23.59 WIB), sudah dipotong hari terakhir periode ujian. */
  sampaiTanggal: string;
  /** Terpotong akhir periode ujian. */
  dipotong: boolean;
}

/**
 * Pilihan dropdown "Berlaku selama": N hari = sampai akhir hari ke-N dengan hari ini (WIB) sebagai hari pertama, dipotong hari terakhir
 * periode ujian. Pilihan yang melewati `maks_hari_dispensasi` tidak ditampilkan. Kosong bila periode sudah berakhir.
 */
export function pilihanHari(sekarang: Date, tglSelesaiPeriode: string, maksHari: number | null): PilihanHari[] {
  const hariIni = tanggalWib(sekarang);
  if (tglSelesaiPeriode < hariIni) return [];
  const batas = maksHari ?? HARI_DISPENSASI_LIST[HARI_DISPENSASI_LIST.length - 1]!;
  return HARI_DISPENSASI_LIST.filter((h) => h <= batas).map((hari) => {
    const sampai = tambahHari(hariIni, hari - 1);
    const dipotong = sampai > tglSelesaiPeriode;
    return { hari, sampaiTanggal: dipotong ? tglSelesaiPeriode : sampai, dipotong };
  });
}

/** Teks pilihan: "3 hari (sampai 20 November 2026)". */
export function labelPilihanHari(p: PilihanHari): string {
  return `${p.hari} hari (sampai ${tanggalIndonesia(p.sampaiTanggal)}${p.dipotong ? ', akhir periode ujian' : ''})`;
}

/** Pilihan-pilihan yang menghasilkan tanggal akhir yang sama dengan pilihan sebelumnya (karena terpotong) tidak diulang. */
export function pilihanUnik(daftar: PilihanHari[]): PilihanHari[] {
  const lihat = new Set<string>();
  return daftar.filter((p) => (lihat.has(p.sampaiTanggal) ? false : (lihat.add(p.sampaiTanggal), true)));
}

export type KeadaanKartu = 'LUNAS' | 'MENUNGGAK' | 'AKTIF' | 'BERAKHIR';

/** Empat keadaan di layar KSR-03 (tabel di spesifikasi). */
export function keadaanKartu(s: Pick<StatusKartu, 'status_akses'>): KeadaanKartu {
  switch (s.status_akses) {
    case 'REGULAR_UNLOCKED': return 'LUNAS';
    case 'TEMPORARY_OVERRIDE': return 'AKTIF';
    case 'EXPIRED_OVERRIDE': return 'BERAKHIR';
    default: return 'MENUNGGAK';
  }
}

/** Form dispensasi hanya untuk siswa yang menunggak: kartu terblokir, atau dispensasi sebelumnya sudah berakhir (perpanjangan). */
export const bolehDispensasi = (s: Pick<StatusKartu, 'status_akses'>): boolean => {
  const k = keadaanKartu(s);
  return k === 'MENUNGGAK' || k === 'BERAKHIR';
};

export function periksaDispensasi(hari: number | null, alasan: string): string | null {
  if (hari === null) return 'Pilih lama dispensasi';
  if (alasan.trim().length < 3) return 'Alasan dispensasi wajib diisi (minimal 3 karakter)';
  if (alasan.trim().length > 500) return 'Alasan maksimal 500 karakter';
  return null;
}

export const bodyDispensasi = (idSiswa: string, idPeriode: string, hari: HariDispensasi, alasan: string): DispensasiRequest => ({
  id_siswa: idSiswa,
  id_periode_ujian: idPeriode,
  hari,
  alasan_dispensasi: alasan.trim(),
});

/** "Dispensasi ke-2" (perpanjangan) mulai dispensasi kedua; null untuk siswa yang belum pernah diberi dispensasi. */
export const labelKe = (kali: number): string | null => (kali > 0 ? `Dispensasi ke-${kali}` : null);

/** `2026-11-18T17:00:00.000Z` (batas eksklusif 00.00 WIB) menjadi hari terakhir berlaku: "18 November 2026". */
export function hariTerakhirBerlaku(isoBatas: string): string {
  return tanggalIndonesia(tanggalWib(new Date(Date.parse(isoBatas) - 1)));
}
