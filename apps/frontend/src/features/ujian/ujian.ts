import type { StatusAksesKartu } from '@siakad/shared-types';

/** Logika murni kartu ujian (tanpa React, supaya bisa diuji). Tabel transisi: API_AND_DB_LOGIC.md §3.1. */
export function labelStatusKartu(s: StatusAksesKartu): { teks: string; warna: 'success' | 'warning' | 'danger'; bisaCetak: boolean } {
  switch (s) {
    case 'REGULAR_UNLOCKED': return { teks: 'Kartu ujian bisa dicetak', warna: 'success', bisaCetak: true };
    case 'TEMPORARY_OVERRIDE': return { teks: 'Kartu sementara (dispensasi)', warna: 'warning', bisaCetak: true };
    case 'EXPIRED_OVERRIDE': return { teks: 'Dispensasi sudah berakhir', warna: 'danger', bisaCetak: false };
    default: return { teks: 'Belum bisa dicetak: masih ada tunggakan SPP', warna: 'danger', bisaCetak: false };
  }
}

/** Nama jenis ujian di kepala kartu. */
export function namaJenisUjian(jenis: string): string {
  const nama: Record<string, string> = { PTS: 'Penilaian Tengah Semester', PAS: 'Penilaian Akhir Semester', PAT: 'Penilaian Akhir Tahun' };
  return nama[jenis] ?? jenis;
}

/**
 * CSS kartu ujian 10 cm × 8 cm (BUG-071): dicetak pada kertas A4 dengan margin aman 10 mm, border luar tetap utuh,
 * memakai `break-inside: avoid` dan tanpa `position: fixed` agar siap cetak jamak.
 */
export const CSS_KARTU_UJIAN = `
.kartu-ujian { width: 100mm; height: 80mm; box-sizing: border-box; background: #fff; color: #000; border: 1px solid #000;
  font-family: Calibri, Carlito, Arial, sans-serif; display: flex; flex-direction: column; overflow: hidden;
  break-inside: avoid; page-break-inside: avoid; }
.kartu-ujian .kop { display: flex; border-bottom: 0.4mm solid #000; height: 19mm; flex: none; }
.kartu-ujian .judul { flex: 1; text-align: center; display: flex; flex-direction: column; justify-content: center; padding: 0 2mm; line-height: 1.25; }
.kartu-ujian .judul .utama { font-size: 14pt; font-weight: 700; }
.kartu-ujian .judul .sub { font-size: 6.5pt; font-weight: 700; text-transform: uppercase; }
.kartu-ujian .judul .sekolah { font-size: 6pt; font-weight: 700; text-transform: uppercase; }
.kartu-ujian .logo { width: 22mm; border-left: 0.4mm solid #000; display: flex; align-items: center; justify-content: center; flex: none; }
.kartu-ujian .logo img { height: 16mm; width: auto; }
.kartu-ujian .isi { flex: 1; padding: 3mm 3mm 2mm; display: flex; flex-direction: column; }
.kartu-ujian table.data { width: 100%; border-collapse: collapse; }
.kartu-ujian table.data td { padding: 0.9mm 0; font-size: 11pt; font-weight: 700; vertical-align: top; }
.kartu-ujian table.data td.k { width: 42%; }
.kartu-ujian table.data td.t { width: 4mm; }
.kartu-ujian .bawah { display: flex; flex: 1; margin-top: 1mm; }
.kartu-ujian .bawah .kiri { width: 42%; font-size: 6pt; font-weight: 700; padding-right: 2mm; }
.kartu-ujian .bawah .ttd { flex: 1; font-size: 7pt; font-weight: 700; line-height: 1.3; padding-left: 4mm; }
.kartu-ujian .bawah .ttd .tgl { font-size: 9pt; }
.kartu-ujian .bawah .ttd .nama { display: block; margin-top: 7mm; border-top: 0.2mm solid #000; width: 48mm; }
@page { size: A4; margin: 10mm; }
@media print {
  .sidebar, .sidebar-backdrop, .header-jenjang, .breadcrumb, .wrapper > div:has(> nav > .breadcrumb), .footer, footer, .d-print-none { display: none !important; }
  .wrapper { padding-inline: 0 !important; min-height: 0 !important; }
  main { padding: 0 !important; }
  body { background: #fff !important; }
  .kartu-ujian { border: 1px solid #000 !important; break-inside: avoid; page-break-inside: avoid; margin: 0; }
}
`;
