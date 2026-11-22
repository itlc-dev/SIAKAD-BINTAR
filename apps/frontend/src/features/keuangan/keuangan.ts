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

const KATA_ANGKA = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];

function terbilangBulat(n: number): string {
  if (n < 12) return KATA_ANGKA[n] ?? '';
  if (n < 20) return `${terbilangBulat(n - 10)} belas`;
  if (n < 100) return `${terbilangBulat(Math.floor(n / 10))} puluh${n % 10 ? ` ${terbilangBulat(n % 10)}` : ''}`;
  if (n < 200) return `seratus${n % 100 ? ` ${terbilangBulat(n % 100)}` : ''}`;
  if (n < 1000) return `${terbilangBulat(Math.floor(n / 100))} ratus${n % 100 ? ` ${terbilangBulat(n % 100)}` : ''}`;
  if (n < 2000) return `seribu${n % 1000 ? ` ${terbilangBulat(n % 1000)}` : ''}`;
  if (n < 1_000_000) return `${terbilangBulat(Math.floor(n / 1000))} ribu${n % 1000 ? ` ${terbilangBulat(n % 1000)}` : ''}`;
  if (n < 1_000_000_000) return `${terbilangBulat(Math.floor(n / 1_000_000))} juta${n % 1_000_000 ? ` ${terbilangBulat(n % 1_000_000)}` : ''}`;
  return `${terbilangBulat(Math.floor(n / 1_000_000_000))} miliar${n % 1_000_000_000 ? ` ${terbilangBulat(n % 1_000_000_000)}` : ''}`;
}

/** Ejaan nominal rupiah untuk kwitansi pembayaran (BUG-073). */
export function terbilangRupiah(n: number): string {
  const bulat = Math.max(0, Math.round(Number.isFinite(n) ? n : 0));
  if (bulat === 0) return 'Nol rupiah';
  const teks = terbilangBulat(bulat).replace(/\s+/g, ' ').trim();
  return `${teks.charAt(0).toUpperCase()}${teks.slice(1)} rupiah`;
}

/**
 * CSS cetak kwitansi 1 halaman A5 landscape / setengah halaman A4 (BUG-073, PRM-04): saat `window.print()`, seluruh chrome aplikasi,
 * modal, dan elemen `.d-print-none` disembunyikan sehingga hanya `.kwitansi-cetak` yang tercetak rapi dalam 1 lembar A5 landscape.
 */
export const CSS_KWITANSI = `
.kwitansi-cetak { max-width: 194mm; margin: 0 auto; padding: 5mm 7mm; background: #fff; color: #000; border: 1px solid #000;
  font-family: Calibri, Carlito, Arial, sans-serif; font-size: 9.5pt; line-height: 1.3; box-sizing: border-box;
  break-inside: avoid; page-break-inside: avoid; }
.kwitansi-cetak .kop { display: flex; align-items: center; gap: 3.5mm; border-bottom: 1.5px solid #000; padding-bottom: 2.2mm; margin-bottom: 3mm; }
.kwitansi-cetak .kop img { height: 12mm; width: auto; flex: none; }
.kwitansi-cetak .kop .nama-yayasan { font-size: 8.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.3px; }
.kwitansi-cetak .kop .nama-unit { font-size: 11pt; font-weight: 700; text-transform: uppercase; }
.kwitansi-cetak .kop .alamat { font-size: 8pt; color: #333; }
.kwitansi-cetak .judul-bar { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 2.5mm; }
.kwitansi-cetak .judul { font-size: 11.5pt; font-weight: 700; letter-spacing: 0.4px; text-transform: uppercase; }
.kwitansi-cetak .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 1mm 6mm; margin-bottom: 2.5mm; font-size: 8.8pt; }
.kwitansi-cetak table.rincian { width: 100%; border-collapse: collapse; margin-bottom: 2.5mm; font-size: 8.8pt; }
.kwitansi-cetak table.rincian th, .kwitansi-cetak table.rincian td { border: 1px solid #000; padding: 1.2mm 2mm; }
.kwitansi-cetak table.rincian th { background: #f2f2f2; text-align: left; }
.kwitansi-cetak table.rincian td.angka, .kwitansi-cetak table.rincian th.angka { text-align: right; white-space: nowrap; }
.kwitansi-cetak .terbilang { border: 1px dashed #333; padding: 1.5mm 2.5mm; margin-bottom: 3mm; font-size: 8.8pt; font-style: italic; }
.kwitansi-cetak .tanda-tangan { display: flex; justify-content: space-between; align-items: flex-end; gap: 6mm; margin-top: 3mm; font-size: 8.8pt; }
.kwitansi-cetak .tanda-tangan .kolom { text-align: center; min-width: 48mm; }
.kwitansi-cetak .tanda-tangan .ruang-ttd { height: 11mm; }
.kwitansi-cetak .tanda-tangan .garis { border-top: 1px solid #000; padding-top: 0.8mm; font-weight: 700; }
.kwitansi-cetak .qr-verifikasi { display: flex; flex-direction: column; align-items: center; text-align: center; font-size: 7pt; color: #333; }
.kwitansi-cetak .qr-verifikasi img { width: 22mm; height: 22mm; display: block; margin-bottom: 0.8mm; }
@page { size: A5 landscape; margin: 8mm; }
@media print {
  .sidebar, .sidebar-backdrop, .header-jenjang, .breadcrumb, .wrapper > div:has(> nav > .breadcrumb),
  .footer, footer, .modal, .modal-backdrop, .d-print-none { display: none !important; }
  .wrapper { padding-inline: 0 !important; min-height: 0 !important; }
  main { padding: 0 !important; }
  body { background: #fff !important; margin: 0 !important; }
  .kwitansi-cetak { border: 1px solid #000 !important; max-width: none; width: 100%; margin: 0; }
}
`;
