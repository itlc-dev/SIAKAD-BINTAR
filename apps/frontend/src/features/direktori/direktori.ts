import type { DirektoriTendikItem, DirektoriTendikQuery, JenisTendik } from '@siakad/shared-types';

export const LABEL_JENIS_TENDIK: Record<JenisTendik, string> = { GURU: 'Guru', STAF: 'Staf' };
export const WARNA_JENIS_TENDIK: Record<JenisTendik, string> = { GURU: 'primary', STAF: 'info' };

/** Batas panjang sama dengan `DirektoriTendikQueryDto` di backend. */
export const MAKS_CARI = 100;

export interface FilterDirektori {
  cari: string;
  jenis: JenisTendik | '';
  jabatan: string;
  halaman: number;
  batas: number;
}

export const FILTER_AWAL: FilterDirektori = { cari: '', jenis: '', jabatan: '', halaman: 1, batas: 20 };

/** Ada filter selain paginasi yang aktif (untuk tombol Reset dan pesan "tidak ada hasil"). */
export const adaFilterAktif = (f: Pick<FilterDirektori, 'cari' | 'jenis' | 'jabatan'>): boolean =>
  f.cari.trim() !== '' || f.jenis !== '' || f.jabatan.trim() !== '';

/** Query ke server: nilai kosong tidak dikirim, teks dipangkas dan dibatasi 100 karakter. */
export function keQueryDirektori(f: FilterDirektori): DirektoriTendikQuery {
  const q = f.cari.trim().slice(0, MAKS_CARI);
  const jabatan = f.jabatan.trim().slice(0, MAKS_CARI);
  return {
    page: f.halaman,
    limit: f.batas,
    ...(q ? { q } : {}),
    ...(f.jenis ? { jenis: f.jenis } : {}),
    ...(jabatan ? { jabatan } : {}),
  };
}

/** Keterangan di bawah nama: jabatan, lalu bagian (staf). Kosong → "-". */
export function keteranganTendik(t: Pick<DirektoriTendikItem, 'jabatan' | 'bagian'>): string {
  const bagian = [t.jabatan, t.bagian].filter((v): v is string => Boolean(v && v.trim()));
  return bagian.length ? bagian.join(' · ') : '-';
}

/** Daftar mata pelajaran yang diampu; guru tanpa pengampu semester aktif ditulis "-". Staf tidak punya mapel. */
export function ringkasMapel(t: Pick<DirektoriTendikItem, 'jenis' | 'mata_pelajaran'>): string {
  if (t.jenis !== 'GURU') return '';
  return t.mata_pelajaran.length ? t.mata_pelajaran.join(', ') : '-';
}
