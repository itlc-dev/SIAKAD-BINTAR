import { tanggalIndonesia } from '../../lib/format';

/**
 * Respons `GET /verifikasi/:token` (F5-07, `apps/backend/src/modules/rapor/verifikasi.controller.ts`). Sengaja TANPA nilai siswa
 * (`API_AND_DB_LOGIC.md` §4.3). Ditulis lokal karena tipenya belum ada di `@siakad/shared-types`.
 */
export interface HasilVerifikasi {
  valid: true;
  jenis_dokumen: string;
  jenjang: string;
  nama_siswa: string;
  nomor_induk: string;
  semester: string;
  tahun_ajaran: string;
  ditandatangani_pada: string | null;
  sha256_hash: string | null;
  /** Khusus Kwitansi Pembayaran (PRM-04). */
  no_kwitansi?: string;
  nominal_bayar?: number;
  metode_pembayaran?: string;
  uraian?: string;
  petugas?: string;
}

/** Waktu ISO (UTC) menjadi tanggal WIB: `2026-11-17T20:00:00Z` adalah 18 November di WIB. */
export function tanggalWib(iso: string | null): string {
  if (!iso) return '-';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '-';
  return tanggalIndonesia(new Date(t + 7 * 60 * 60 * 1000).toISOString().slice(0, 10));
}

/** Sidik jari panjang dipotong untuk tampilan ponsel: 12 karakter awal … 8 karakter akhir. */
export const potongHash = (h: string): string => (h.length > 24 ? `${h.slice(0, 12)}…${h.slice(-8)}` : h);

/** SHA-256 heksadesimal (huruf kecil) dari isi berkas, dihitung di browser. Berkas tidak dikirim ke server. */
export async function sha256Hex(isi: ArrayBuffer): Promise<string> {
  const hasil = await crypto.subtle.digest('SHA-256', isi);
  return [...new Uint8Array(hasil)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const hashSama = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
