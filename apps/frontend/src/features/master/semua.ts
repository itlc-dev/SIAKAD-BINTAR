import type { AxiosRequestConfig } from 'axios';
import { ambil, type Hasil } from '../../lib/api-client';

/** Pagar: 100 halaman x 100 baris. Daftar referensi sebesar ini bukan dropdown lagi, dan loop tidak boleh berjalan tanpa batas. */
export const MAKS_HALAMAN = 100;

/**
 * Semua baris sebuah daftar berpaginasi untuk dropdown dan peta referensi (BUG-111). `GET` daftar membatasi 100 baris per halaman, jadi
 * dropdown yang hanya mengambil halaman pertama memotong data: SD punya 176 pengampu dan 120 mapel, sebagian tidak bisa dipilih. Mengambil
 * halaman berikutnya sampai `total_pages` habis, lalu mengembalikan bentuk yang sama dengan `ambil` (data gabungan, meta satu halaman) supaya
 * pemakai lama tidak perlu diubah. Halaman pertama menentukan jumlah halaman; galat di halaman mana pun menggagalkan seluruhnya
 * (dropdown setengah terisi lebih menyesatkan daripada galat).
 */
export async function ambilSemua<T>(url: string, params: Record<string, unknown> = {}, config?: AxiosRequestConfig): Promise<Hasil<T[]>> {
  const gabung: T[] = [];
  let pertama: Hasil<T[]> | null = null;
  for (let page = 1; page <= MAKS_HALAMAN; page++) {
    const r = await ambil<T[]>(url, { ...config, params: { ...params, limit: 100, page } });
    pertama ??= r;
    gabung.push(...r.data);
    if (r.data.length === 0 || !r.meta || page >= r.meta.total_pages) break;
  }
  const dasar = pertama as Hasil<T[]>;
  return { ...dasar, data: gabung, meta: dasar.meta ? { page: 1, limit: gabung.length, total: gabung.length, total_pages: 1 } : null };
}
