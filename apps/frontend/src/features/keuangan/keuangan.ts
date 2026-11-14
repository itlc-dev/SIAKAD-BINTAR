import type { StatusTagihan, TagihanBaris } from '@siakad/shared-types';

/** Logika murni layar keuangan (tanpa React, supaya bisa diuji). */

/** `150000` -> `Rp 150.000`. */
export const rupiah = (n: number): string => `Rp ${new Intl.NumberFormat('id-ID').format(n)}`;

/** `2026-11` -> `November 2026`; NULL (tagihan sekali bayar) -> `-`. */
export function namaBulan(bulan: string | null): string {
  if (!bulan) return '-';
  const m = /^(\d{4})-(\d{2})$/.exec(bulan);
  if (!m) return bulan;
  const nama = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][Number(m[2]) - 1];
  return nama ? `${nama} ${m[1]}` : bulan;
}

export function labelStatusTagihan(s: StatusTagihan): { teks: string; warna: 'success' | 'warning' | 'danger' | 'secondary' } {
  switch (s) {
    case 'LUNAS': return { teks: 'Lunas', warna: 'success' };
    case 'SEBAGIAN': return { teks: 'Sebagian', warna: 'warning' };
    case 'BELUM_BAYAR': return { teks: 'Belum bayar', warna: 'danger' };
    default: return { teks: 'Batal', warna: 'secondary' };
  }
}

/** Tagihan yang bisa dibayar di KSR-02: BELUM_BAYAR dan SEBAGIAN, urut jatuh tempo terlama. */
export function tagihanBisaDibayar(daftar: TagihanBaris[]): TagihanBaris[] {
  return daftar
    .filter((t) => t.status_tagihan === 'BELUM_BAYAR' || t.status_tagihan === 'SEBAGIAN')
    .sort((a, b) => a.tgl_jatuh_tempo.localeCompare(b.tgl_jatuh_tempo) || a.id.localeCompare(b.id));
}

export interface PilihanBayar {
  id_tagihan: string;
  sisa: number;
  nominal: number;
}

/** Validasi klien sebelum mengirim (KSR-02 langkah 2): minimal satu tagihan, tiap nominal > 0 dan <= sisa. Server tetap memeriksa ulang. */
export function validasiBayar(pilihan: PilihanBayar[]): string | null {
  if (pilihan.length === 0) return 'Pilih minimal satu tagihan';
  for (const p of pilihan) {
    if (!Number.isFinite(p.nominal) || p.nominal <= 0) return 'Nominal bayar harus lebih dari 0';
    if (p.nominal > p.sisa) return `Nominal ${rupiah(p.nominal)} melebihi sisa tagihan ${rupiah(p.sisa)}`;
  }
  return null;
}

export const totalBayar = (pilihan: PilihanBayar[]): number => pilihan.reduce((a, p) => a + p.nominal, 0);

/** Selisih kas saat tutup shift (KSR-01): positif = uang fisik kurang. Catatan wajib bila tidak nol. */
export const selisihKas = (saldoAwal: number, penerimaan: number, saldoAkhir: number): number =>
  Math.round((saldoAwal + penerimaan - saldoAkhir) * 100) / 100;
