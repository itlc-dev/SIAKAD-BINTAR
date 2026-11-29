/** Jenis prestasi siswa sesuai CHECK constraint `ck_prestasi_jenis` di database. */
export const JENIS_PRESTASI_LIST = ['AKADEMIK', 'NON_AKADEMIK'] as const;
export type JenisPrestasi = (typeof JENIS_PRESTASI_LIST)[number];

/** Tingkat prestasi siswa sesuai CHECK constraint `ck_prestasi_tingkat` di database. */
export const TINGKAT_PRESTASI_LIST = [
  'SEKOLAH',
  'KECAMATAN',
  'KABUPATEN',
  'PROVINSI',
  'NASIONAL',
  'INTERNASIONAL',
] as const;
export type TingkatPrestasi = (typeof TINGKAT_PRESTASI_LIST)[number];

/** Satu entri prestasi siswa (`GET /prestasi`, `GET /prestasi/:id`, `GET /prestasi/saya`). */
export interface PrestasiSiswaItem {
  id: string;
  id_siswa: string;
  nama_siswa: string;
  nis: string | null;
  nisn: string | null;
  id_semester: string;
  nama_semester: string;
  tahun_ajaran: string;
  jenis: JenisPrestasi;
  nama: string;
  tingkat: TingkatPrestasi;
  keterangan: string | null;
  created_at: string;
  updated_at: string;
}

export interface ListPrestasiQuery {
  q?: string;
  id_siswa?: string;
  id_semester?: string;
  jenis?: JenisPrestasi;
  tingkat?: TingkatPrestasi;
  page?: number;
  limit?: number;
}

export interface CreatePrestasiRequest {
  id_siswa: string;
  id_semester: string;
  jenis: JenisPrestasi;
  nama: string;
  tingkat: TingkatPrestasi;
  keterangan?: string | null;
}

export interface UpdatePrestasiRequest {
  id_semester?: string;
  jenis?: JenisPrestasi;
  nama?: string;
  tingkat?: TingkatPrestasi;
  keterangan?: string | null;
}
