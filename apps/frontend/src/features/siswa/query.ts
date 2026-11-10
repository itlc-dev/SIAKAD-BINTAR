export interface ListSiswaQuery {
  page: number;
  limit: number;
  /** Kata kunci pencarian. Backend (ListSiswaQueryDto) hanya menerima `q`; nama lain ditolak 400 (forbidNonWhitelisted). */
  q: string;
}

/** Params GET /siswa. `q` kosong dibuang supaya tidak terkirim sebagai `q=`. Modul murni agar mudah diuji. */
export const paramDaftarSiswa = (q: ListSiswaQuery) => ({ page: q.page, limit: q.limit, q: q.q || undefined });
