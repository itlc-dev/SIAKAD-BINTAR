import type { DasarRincian, DashboardPintasan, DashboardRincian } from '@siakad/shared-types';

// Fungsi murni untuk ADM-01 (dashboard jenjang), agar bisa diuji. Tidak menghitung ulang angka: database yang menghitung (PLAN §7.2).

/** Null = belum ada yang tercatat hari itu. Ditampilkan "–", bukan "0%", supaya "belum diisi" tidak terbaca "semua bolos". */
export const tampilPersen = (persen: number | null): string =>
  persen === null ? '–' : `${new Intl.NumberFormat('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(persen)}%`;

export const tampilNilai = (nilai: number | null | undefined): string =>
  nilai === null || nilai === undefined ? '–' : new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(nilai);

export const judulRincian = (dasar: DasarRincian): string => (dasar === 'PEMINATAN' ? 'Rincian per Peminatan' : 'Rincian per Tingkat');
export const kolomKunci = (dasar: DasarRincian): string => (dasar === 'PEMINATAN' ? 'Peminatan' : 'Tingkat');

/** Satu baris rincian: peminatan apa adanya (TKR), tingkat sebagai "Kelas 11". */
export const labelKunci = (dasar: DasarRincian, kunci: string): string => (dasar === 'PEMINATAN' ? kunci : `Kelas ${kunci}`);

export interface Pengingat {
  kode: 'semester' | 'wali' | 'rapor';
  warna: 'warning' | 'info';
  teks: string;
  /** Route halaman yang menyelesaikan pengingat itu. */
  tautan: string;
}

/**
 * Pintasan tugas (ADM-01): hanya yang butuh tindakan. Semester belum aktif didahulukan karena menggugurkan angka lain. Rapor menunggu hanya
 * ada untuk Kepala Sekolah (field `rapor_menunggu` tidak dikirim ke Admin Jenjang).
 */
export function susunPengingat(p: DashboardPintasan): Pengingat[] {
  const hasil: Pengingat[] = [];
  if (!p.semester_aktif) {
    hasil.push({ kode: 'semester', warna: 'warning', teks: 'Semester aktif belum diatur. Angka rombel, kehadiran, dan rincian belum bisa dihitung.', tautan: '/admin/tahun-ajaran' });
  }
  if (p.rombel_tanpa_wali > 0) {
    hasil.push({ kode: 'wali', warna: 'warning', teks: `${p.rombel_tanpa_wali} rombel belum punya wali kelas.`, tautan: '/admin/rombel' });
  }
  if ((p.rapor_menunggu ?? 0) > 0) {
    hasil.push({ kode: 'rapor', warna: 'info', teks: `${p.rapor_menunggu} rapor menunggu persetujuan.`, tautan: '/admin/rapor/persetujuan' });
  }
  return hasil;
}

/** Jumlah siswa pada semua baris rincian. Dipakai untuk memeriksa bahwa rincian + belum ditempatkan = siswa aktif. */
export const jumlahSiswaRincian = (r: DashboardRincian[]): number => r.reduce((n, x) => n + x.siswa, 0);
