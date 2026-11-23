import { JENIS_RUANGAN_BAKU, JENIS_RUANGAN_MAKS, KETERANGAN_KONDISI_MAKS, KONDISI_RUANGAN_LIST, type ApiFieldError } from '@siakad/shared-types';

// Logika murni form Ruangan (ADM-33, BUG-089). Jenis: Kelas, Lab, Aula, atau Lainnya dengan isian teks. Kondisi: BAIK atau TIDAK BAIK
// dengan keterangan. Batas panjang diambil dari shared-types supaya sama dengan server.

export const LAINNYA = 'Lainnya';
export { KONDISI_RUANGAN_LIST, JENIS_RUANGAN_MAKS, KETERANGAN_KONDISI_MAKS };

/** Nilai `jenis_ruangan` dari API menjadi pilihan dropdown + isian teks. Teks yang bukan jenis baku menjadi "Lainnya" dengan isian itu. */
export function jenisKeForm(jenis: string | null): { jenis: string; jenis_lain: string } {
  if (!jenis) return { jenis: '', jenis_lain: '' };
  const baku = JENIS_RUANGAN_BAKU.find((j) => j.toLowerCase() === jenis.toLowerCase());
  return baku ? { jenis: baku, jenis_lain: '' } : { jenis: LAINNYA, jenis_lain: jenis };
}

/** Pilihan dropdown + isian "Lainnya" menjadi satu nilai API; null bila kosong. */
export function jenisDariForm(jenis: string, lain: string): string | null {
  if (jenis === '') return null;
  if (jenis === LAINNYA) return lain.trim() === '' ? null : lain.trim();
  return jenis;
}

export function periksaRuangan(n: { jenis: string; jenis_lain: string; kondisi: string; keterangan_kondisi: string }): ApiFieldError[] {
  const g: ApiFieldError[] = [];
  if (n.jenis === LAINNYA) {
    if (n.jenis_lain.trim() === '') g.push({ field: 'jenis_lain', message: 'Isi jenis ruangan' });
    else if (n.jenis_lain.trim().length > JENIS_RUANGAN_MAKS) g.push({ field: 'jenis_lain', message: `Jenis ruangan maksimal ${JENIS_RUANGAN_MAKS} karakter` });
  }
  if (n.kondisi !== '' && !(KONDISI_RUANGAN_LIST as readonly string[]).includes(n.kondisi)) g.push({ field: 'kondisi', message: 'Pilih BAIK atau TIDAK BAIK' });
  if (n.keterangan_kondisi.trim().length > KETERANGAN_KONDISI_MAKS) g.push({ field: 'keterangan_kondisi', message: `Keterangan maksimal ${KETERANGAN_KONDISI_MAKS} karakter` });
  return g;
}
