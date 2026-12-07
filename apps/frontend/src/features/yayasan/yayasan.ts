import {
  JENJANG_LIST,
  type Jenjang,
  type LaporanKeuanganYayasanQuery,
  type LaporanKeuanganYayasanResponse,
} from '@siakad/shared-types';

/**
 * Logika murni Portal Yayasan YAY-01 (Dasbor Yayasan) & YAY-05 (Laporan Keuangan Yayasan).
 * Tanpa React dan tanpa `window`. Angka uang dari server berupa string desimal eksak (PLAN §7.2).
 */
export const TAHUN_LAPORAN_MIN = 2000;
export const TAHUN_LAPORAN_MAKS = 2100;
export const MAKS_BULAN_LAPORAN = 36;

export const LABEL_SINGKAT_JENJANG: Record<Jenjang, string> = {
  SD: 'SD',
  SMP: 'SMP',
  MTS: 'MTs',
  SMA: 'SMA',
  SMKTR: 'SMK-TR',
  SMKBM: 'SMK-BM',
  DEMO: 'DEMO',
};

const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN_PANJANG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
const ZONA_WIB_MS = 7 * 60 * 60 * 1000;

/**
 * Format string desimal eksak dari server menjadi rupiah Indonesia tanpa kehilangan presisi floating-point:
 * `"1500000"` → `"Rp 1.500.000"`, `"1500000.50"` → `"Rp 1.500.000,50"`, `"-5000"` → `"-Rp 5.000"`.
 */
export function rupiahString(nilai: string | null | undefined): string {
  if (nilai === null || nilai === undefined) return '-';
  const bersih = nilai.trim();
  if (!bersih) return '-';
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(bersih);
  if (!m) return bersih;
  const negatif = Boolean(m[1]);
  const bulat = (m[2] ?? '0').replace(/^0+(?=\d)/, '');
  const ribuan = bulat.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const desimal = m[3] && !/^0+$/.test(m[3]) ? `,${m[3]}` : '';
  return `${negatif ? '-' : ''}Rp ${ribuan}${desimal}`;
}

/** Untuk matriks tren bulanan yang padat: nol ditampilkan `-` agar angka aktif lebih mudah dibaca. */
export function rupiahMatriks(nilai: string | null | undefined): string {
  if (!nilai) return '-';
  const bersih = nilai.trim();
  if (/^-?0(?:\.0+)?$/.test(bersih)) return '-';
  return rupiahString(bersih);
}

/** ISO timestamp → `"HH.mm WIB"` deterministik (UTC+7, bebas zona waktu lokal perangkat). */
export function formatPukulWib(iso: string | null | undefined): string {
  if (!iso) return '-';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  const wib = new Date(ms + ZONA_WIB_MS);
  const jam = String(wib.getUTCHours()).padStart(2, '0');
  const menit = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${jam}.${menit} WIB`;
}

/** ISO timestamp → `"28 November 2026, 17.25 WIB"` (UTC+7). */
export function formatTanggalPukulWib(iso: string | null | undefined): string {
  if (!iso) return '-';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  const wib = new Date(ms + ZONA_WIB_MS);
  const tgl = wib.getUTCDate();
  const bulan = BULAN_PANJANG[wib.getUTCMonth()] ?? '';
  const tahun = wib.getUTCFullYear();
  return `${tgl} ${bulan} ${tahun}, ${formatPukulWib(iso)}`;
}

/** `94.5` → `"94,5%"`, `null` → `"-"`. */
export function formatPersenKehadiran(persen: number | null | undefined): string {
  if (persen === null || persen === undefined || Number.isNaN(persen)) return '-';
  return `${persen.toFixed(1).replace('.', ',')}%`;
}

/** `"2026-11"` → `"Nov 2026"`. */
export function labelBulanPendek(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym.trim());
  if (!m) return ym;
  const nama = BULAN_PENDEK[Number(m[2]) - 1];
  return nama ? `${nama} ${m[1]}` : ym;
}

/** Tahun berjalan WIB (`YYYY`) untuk default filter YAY-05. */
export function tahunSekarangWib(sekarang: Date = new Date()): number {
  return new Date(sekarang.getTime() + ZONA_WIB_MS).getUTCFullYear();
}

export interface FilterKeuanganYayasan {
  tahun: string;
  dari: string;
  sampai: string;
}

const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

/** Jumlah bulan inklusif antara dua tanggal `YYYY-MM-DD`. */
export function hitungJumlahBulanInklusif(dari: string, sampai: string): number {
  const y1 = Number(dari.slice(0, 4));
  const m1 = Number(dari.slice(5, 7));
  const y2 = Number(sampai.slice(0, 4));
  const m2 = Number(sampai.slice(5, 7));
  return (y2 - y1) * 12 + (m2 - m1) + 1;
}

/** Validasi klien untuk filter YAY-05. Mengembalikan pesan galat atau `null` bila sah. */
export function validasiFilterKeuangan(f: FilterKeuanganYayasan): string | null {
  const tahun = f.tahun.trim();
  const dari = f.dari.trim();
  const sampai = f.sampai.trim();

  if (tahun) {
    if (!/^\d{4}$/.test(tahun)) return 'Tahun harus 4 digit angka';
    const n = Number(tahun);
    if (n < TAHUN_LAPORAN_MIN || n > TAHUN_LAPORAN_MAKS) {
      return `Tahun harus antara ${TAHUN_LAPORAN_MIN} dan ${TAHUN_LAPORAN_MAKS}`;
    }
  }
  if (dari && !POLA_TANGGAL.test(dari)) return 'Tanggal dari harus berformat YYYY-MM-DD';
  if (sampai && !POLA_TANGGAL.test(sampai)) return 'Tanggal sampai harus berformat YYYY-MM-DD';
  if (dari && sampai) {
    if (dari > sampai) return 'Tanggal dari tidak boleh melebihi tanggal sampai';
    if (hitungJumlahBulanInklusif(dari, sampai) > MAKS_BULAN_LAPORAN) {
      return `Rentang laporan maksimal ${MAKS_BULAN_LAPORAN} bulan`;
    }
  }
  return null;
}

/** Menyusun query `GET /keuangan/laporan/yayasan`. Bila rentang tanggal diisi, `tahun` tidak perlu memaksa menimpa rentang. */
export function keQueryKeuangan(f: FilterKeuanganYayasan): LaporanKeuanganYayasanQuery {
  const q: LaporanKeuanganYayasanQuery = {};
  const tahun = f.tahun.trim();
  const dari = f.dari.trim();
  const sampai = f.sampai.trim();
  if (dari) q.dari = dari;
  if (sampai) q.sampai = sampai;
  if (!dari && !sampai && tahun) q.tahun = Number(tahun);
  return q;
}

/** Menyusun baris CSV siap unduh (rekap per jenjang + tren bulanan) dengan angka eksak dari server. */
export function barisCsvKeuanganYayasan(data: LaporanKeuanganYayasanResponse): (string | number)[][] {
  const baris: (string | number)[][] = [
    ['Laporan Keuangan Yayasan', `Periode ${data.dari} s.d. ${data.sampai}`],
    [],
    ['REKAP PER JENJANG'],
    ['Jenjang', 'Nama Unit', 'Pendapatan (Rp)', 'Tunggakan (Rp)', 'Siswa Menunggak', 'Jumlah Transaksi'],
    ...data.per_jenjang.map((r) => [
      r.jenjang,
      r.nama_jenjang,
      r.pendapatan,
      r.tunggakan,
      r.siswa_menunggak,
      r.jumlah_transaksi,
    ]),
    [
      'TOTAL',
      'Seluruh Yayasan',
      data.ringkasan.total_pendapatan,
      data.ringkasan.total_tunggakan,
      data.ringkasan.total_siswa_menunggak,
      data.ringkasan.jumlah_transaksi,
    ],
    [],
    ['TREN PENDAPATAN BULANAN (Rp)'],
    ['Bulan', ...JENJANG_LIST.map((j) => LABEL_SINGKAT_JENJANG[j]), 'Total Bulan'],
    ...data.tren_bulanan.map((t) => [t.bulan, ...JENJANG_LIST.map((j) => t.per_jenjang[j] ?? '0'), t.total]),
  ];
  return baris;
}

/** CSS cetak A4 landscape untuk YAY-05: `@page` top-level, cegah flex-clipping, pulihkan padding kartu, dan dukung tabel multi-halaman. */
export const CSS_CETAK_KEUANGAN_YAYASAN = `
@page { size: A4 landscape; margin: 10mm; }
@media print {
  .sidebar, .sidebar-backdrop, .header-jenjang, .breadcrumb, .wrapper > div:has(> nav > .breadcrumb),
  .footer, footer, .d-print-none { display: none !important; }
  .wrapper, .body { display: block !important; overflow: visible !important; padding-inline: 0 !important; min-height: 0 !important; }
  main { padding: 0 !important; }
  body { background: #fff !important; color: #000 !important; font-size: 8.5pt; }
  .laporan-keuangan-cetak .card { border: 1px solid #bbb !important; box-shadow: none !important; break-inside: auto !important; page-break-inside: auto !important; margin-bottom: 10px !important; }
  .laporan-keuangan-cetak .card-header { padding: 5px 8px !important; background: #f3f4f6 !important; border-bottom: 1px solid #bbb !important; font-weight: 700; }
  .laporan-keuangan-cetak .card-body { padding: 8px !important; }
  .laporan-keuangan-cetak .cetak-blok-utuh,
  .laporan-keuangan-cetak .kop-laporan-cetak,
  .laporan-keuangan-cetak .tanda-tangan-cetak { break-inside: avoid !important; page-break-inside: avoid !important; }
  .laporan-keuangan-cetak table { width: 100% !important; font-size: 8pt !important; border-collapse: collapse !important; }
  .laporan-keuangan-cetak th, .laporan-keuangan-cetak td { padding: 3px 5px !important; border-color: #999 !important; }
  .laporan-keuangan-cetak thead { display: table-header-group; }
  .laporan-keuangan-cetak tfoot { display: table-footer-group; }
}
`;
