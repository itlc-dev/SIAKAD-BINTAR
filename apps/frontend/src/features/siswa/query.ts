export interface ListSiswaQuery {
  page: number;
  limit: number;
  /** Kata kunci pencarian. Backend (ListSiswaQueryDto) hanya menerima `q`; nama lain ditolak 400 (forbidNonWhitelisted). */
  q: string;
  /** Filter PRM-08 dan BUG-077; kosong = tidak disaring. */
  status_siswa?: string;
  tahun_masuk?: string;
  tingkat?: string;
  jenis_kelamin?: string;
  agama?: string;
  id_rombel?: string;
  /** Hanya siswa AKTIF yang belum berrombel di semester aktif. */
  belum_berrombel?: boolean;
}

/** Params GET /siswa. `q` kosong dibuang supaya tidak terkirim sebagai `q=`. Modul murni agar mudah diuji. */
export const paramDaftarSiswa = (q: ListSiswaQuery) => ({
  page: q.page,
  limit: q.limit,
  q: q.q || undefined,
  status_siswa: q.status_siswa || undefined,
  tahun_masuk: q.tahun_masuk || undefined,
  tingkat: q.tingkat || undefined,
  jenis_kelamin: q.jenis_kelamin || undefined,
  agama: q.agama || undefined,
  id_rombel: q.id_rombel || undefined,
  belum_berrombel: q.belum_berrombel ? true : undefined,
});

/** Tahun masuk yang boleh dikirim: 4 digit, atau kosong. Isian setengah jalan ("20") tidak dikirim supaya server tidak menjawab 400. */
export const tahunMasukSah = (s: string): string => (/^\d{4}$/.test(s.trim()) ? s.trim() : '');
