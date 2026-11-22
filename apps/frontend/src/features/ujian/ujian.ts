import type { PesertaUjianBaris, StatusAksesKartu } from '@siakad/shared-types';

/** Logika murni kartu ujian (tanpa React, supaya bisa diuji). Tabel transisi: API_AND_DB_LOGIC.md §3.1. */
export function labelStatusKartu(s: StatusAksesKartu): { teks: string; warna: 'success' | 'warning' | 'danger'; bisaCetak: boolean } {
  switch (s) {
    case 'REGULAR_UNLOCKED': return { teks: 'Kartu ujian bisa dicetak', warna: 'success', bisaCetak: true };
    case 'TEMPORARY_OVERRIDE': return { teks: 'Kartu sementara (dispensasi)', warna: 'warning', bisaCetak: true };
    case 'EXPIRED_OVERRIDE': return { teks: 'Dispensasi sudah berakhir', warna: 'danger', bisaCetak: false };
    default: return { teks: 'Belum bisa dicetak: masih ada tunggakan SPP', warna: 'danger', bisaCetak: false };
  }
}

/** Nama jenis ujian di kepala kartu (K-08 / PRM-06: hanya PTS dan PAS di kedua semester, tanpa PAT). */
export function namaJenisUjian(jenis: string): string {
  const nama: Record<string, string> = { PTS: 'Penilaian Tengah Semester', PAS: 'Penilaian Akhir Semester' };
  return nama[jenis] ?? jenis;
}

/** Tahun pelajaran dari tanggal mulai ujian: Juli–Desember = tahun ini/depan, Januari–Juni = tahun lalu/ini. */
export function tahunPelajaranDariTanggal(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})/.exec(iso);
  if (!m) return null;
  const tahun = Number(m[1]);
  return Number(m[2]) >= 7 ? `${tahun}/${tahun + 1}` : `${tahun - 1}/${tahun}`;
}

/** Semester dari tanggal mulai ujian: Juli–Desember = Ganjil, Januari–Juni = Genap (PRM-06). */
export function semesterDariTanggal(iso: string): 'Ganjil' | 'Genap' | null {
  const m = /^(\d{4})-(\d{2})/.exec(iso);
  if (!m) return null;
  return Number(m[2]) >= 7 ? 'Ganjil' : 'Genap';
}

/** Varian template kartu ujian (PRM-06 / K-08): PAS memiliki judul, label semester, dan aksen kop tersendiri dibanding PTS. */
export function infoTemplateKartu(jenis: string, tglMulai: string): {
  adalahPas: boolean;
  judulUtama: string;
  subJudul: string;
  labelSemester: string | null;
  tahunPelajaran: string | null;
} {
  const kode = jenis.toUpperCase();
  const adalahPas = kode === 'PAS';
  const sem = semesterDariTanggal(tglMulai);
  return {
    adalahPas,
    judulUtama: adalahPas ? 'KARTU PESERTA PAS' : 'KARTU PESERTA',
    subJudul: namaJenisUjian(kode),
    labelSemester: sem ? `Semester ${sem}` : null,
    tahunPelajaran: tahunPelajaranDariTanggal(tglMulai),
  };
}

/** Item siswa di keranjang cetak jamak (PRM-05). */
export interface ItemKeranjangKartu {
  id_siswa: string;
  nama_lengkap: string;
  nis: string | null;
  nama_rombel: string | null;
}

/** 6 kartu 90 × 80 mm (2 kolom × 3 baris) pas pada kertas A4 (210 × 297 mm) dengan margin aman 10 mm. */
export const KARTU_PER_HALAMAN_A4 = 6;

export function bagiLembarKartu<T>(daftar: readonly T[], perHalaman = KARTU_PER_HALAMAN_A4): T[][] {
  const hasil: T[][] = [];
  for (let i = 0; i < daftar.length; i += perHalaman) hasil.push(daftar.slice(i, i + perHalaman));
  return hasil;
}

/** Tambah siswa ke keranjang tanpa duplikat, mempertahankan urutan masuk. */
export function tambahKeKeranjang(awal: readonly ItemKeranjangKartu[], baru: readonly ItemKeranjangKartu[]): ItemKeranjangKartu[] {
  const ada = new Set(awal.map((x) => x.id_siswa));
  const hasil = [...awal];
  for (const item of baru) {
    if (!ada.has(item.id_siswa)) {
      ada.add(item.id_siswa);
      hasil.push(item);
    }
  }
  return hasil;
}

export function hapusDariKeranjang(awal: readonly ItemKeranjangKartu[], idSiswa: string): ItemKeranjangKartu[] {
  return awal.filter((x) => x.id_siswa !== idSiswa);
}

/** Daftar rombel unik dari baris peserta ujian (urut alfabet) untuk pemilih cetak 1 rombel di ADM-38 (PRM-05). */
export function ekstrakRombelPeserta(peserta: readonly PesertaUjianBaris[]): { id: string; nama: string; jumlah: number }[] {
  const peta = new Map<string, { id: string; nama: string; jumlah: number }>();
  for (const p of peserta) {
    if (!p.id_rombel || !p.nama_rombel) continue;
    const lama = peta.get(p.id_rombel);
    if (lama) lama.jumlah += 1;
    else peta.set(p.id_rombel, { id: p.id_rombel, nama: p.nama_rombel, jumlah: 1 });
  }
  return [...peta.values()].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
}

/** Daftar ruang ujian unik dari baris peserta (urut alfabet) untuk filter di ADM-38. */
export function ekstrakRuangPeserta(peserta: readonly PesertaUjianBaris[]): { id: string; nama: string; jumlah: number }[] {
  const peta = new Map<string, { id: string; nama: string; jumlah: number }>();
  for (const p of peserta) {
    const lama = peta.get(p.id_ruang_ujian);
    if (lama) lama.jumlah += 1;
    else peta.set(p.id_ruang_ujian, { id: p.id_ruang_ujian, nama: p.nama_ruangan, jumlah: 1 });
  }
  return [...peta.values()].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
}

/**
 * CSS kartu ujian: tunggal 100 × 80 mm (BUG-071) dan jamak 6 kartu 90 × 80 mm per A4 (PRM-05: 2 × 90 + 5 = 185 mm <= 190 mm;
 * 3 × 80 + 10 = 250 mm <= 277 mm dengan margin aman 10 mm), border luar tetap utuh, memakai `break-inside: avoid` tanpa `position: fixed`.
 */
export const CSS_KARTU_UJIAN = `
.kartu-ujian { width: 100mm; height: 80mm; box-sizing: border-box; background: #fff; color: #000; border: 1px solid #000;
  font-family: Calibri, Carlito, Arial, sans-serif; display: flex; flex-direction: column; overflow: hidden;
  break-inside: avoid; page-break-inside: avoid; }
.kartu-ujian.kartu-ujian-jamak { width: 90mm; height: 80mm; }
.kartu-ujian .kop { display: flex; border-bottom: 0.4mm solid #000; height: 19mm; flex: none; }
.kartu-ujian.kartu-ujian-pas .kop { background: #eef3fa; border-bottom-width: 0.6mm; }
.kartu-ujian .judul { flex: 1; text-align: center; display: flex; flex-direction: column; justify-content: center; padding: 0 2mm; line-height: 1.25; }
.kartu-ujian .judul .utama { font-size: 14pt; font-weight: 700; }
.kartu-ujian.kartu-ujian-jamak .judul .utama { font-size: 12.5pt; }
.kartu-ujian.kartu-ujian-pas .judul .utama { font-size: 12.5pt; letter-spacing: 0.2px; }
.kartu-ujian.kartu-ujian-jamak.kartu-ujian-pas .judul .utama { font-size: 11.5pt; }
.kartu-ujian .judul .sub { font-size: 6.5pt; font-weight: 700; text-transform: uppercase; }
.kartu-ujian .judul .sekolah { font-size: 6pt; font-weight: 700; text-transform: uppercase; }
.kartu-ujian .judul .periode-pas { font-size: 5.8pt; font-weight: 700; text-transform: uppercase; }
.kartu-ujian .logo { width: 22mm; border-left: 0.4mm solid #000; display: flex; align-items: center; justify-content: center; flex: none; }
.kartu-ujian.kartu-ujian-jamak .logo { width: 19mm; }
.kartu-ujian .logo img { height: 16mm; width: auto; }
.kartu-ujian.kartu-ujian-jamak .logo img { height: 14mm; }
.kartu-ujian .isi { flex: 1; padding: 3mm 3mm 2mm; display: flex; flex-direction: column; }
.kartu-ujian table.data { width: 100%; border-collapse: collapse; }
.kartu-ujian table.data td { padding: 0.9mm 0; font-size: 11pt; font-weight: 700; vertical-align: top; }
.kartu-ujian.kartu-ujian-jamak table.data td { font-size: 9.5pt; padding: 0.7mm 0; }
.kartu-ujian table.data td.k { width: 42%; }
.kartu-ujian table.data td.t { width: 4mm; }
.kartu-ujian .bawah { display: flex; flex: 1; margin-top: 1mm; }
.kartu-ujian .bawah .kiri { width: 42%; font-size: 6pt; font-weight: 700; padding-right: 2mm; }
.kartu-ujian .bawah .ttd { flex: 1; font-size: 7pt; font-weight: 700; line-height: 1.3; padding-left: 4mm; }
.kartu-ujian.kartu-ujian-jamak .bawah .ttd { font-size: 6.5pt; padding-left: 2mm; }
.kartu-ujian .bawah .ttd .tgl { font-size: 9pt; }
.kartu-ujian.kartu-ujian-jamak .bawah .ttd .tgl { font-size: 8pt; }
.kartu-ujian .bawah .ttd .nama { display: block; margin-top: 7mm; border-top: 0.2mm solid #000; width: 48mm; }
.kartu-ujian.kartu-ujian-jamak .bawah .ttd .nama { width: 42mm; }
.lembar-kartu-jamak { display: grid; grid-template-columns: repeat(2, 90mm); gap: 5mm; justify-content: start; margin-bottom: 6mm; }
@page { size: A4; margin: 10mm; }
@media print {
  .sidebar, .sidebar-backdrop, .header-jenjang, .breadcrumb, .wrapper > div:has(> nav > .breadcrumb), .footer, footer, .d-print-none { display: none !important; }
  .wrapper { padding-inline: 0 !important; min-height: 0 !important; }
  main { padding: 0 !important; }
  body { background: #fff !important; }
  .kartu-ujian { border: 1px solid #000 !important; break-inside: avoid; page-break-inside: avoid; margin: 0; }
  .kartu-ujian.kartu-ujian-pas .kop { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .lembar-kartu-jamak { margin-bottom: 0; break-after: page; page-break-after: always; }
  .lembar-kartu-jamak:last-child { break-after: auto; page-break-after: auto; }
}
`;
