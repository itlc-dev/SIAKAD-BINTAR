import { ambil, hapus, kirim } from '../../lib/api-client';
import type { SiswaBaris } from '../../mocks/siswa';

// SEMENTARA: tipe payload siswa belum ada di shared-types (F2-03, Yosua). Dipakai SiswaBaris dari mocks sampai itu ada.
export type { SiswaBaris };

export interface ListSiswaQuery {
  page: number;
  limit: number;
  search: string;
}

/** SEMENTARA: bentuk payload POST /siswa menunggu F2-03. */
export interface BuatSiswaRequest {
  nama_lengkap: string;
  nis: string;
  nisn: string;
  jenis_kelamin: 'L' | 'P';
  tahun_masuk: number;
}

export const daftarSiswa = (q: ListSiswaQuery) => ambil<SiswaBaris[]>('/siswa', { params: q });
export const buatSiswa = (body: BuatSiswaRequest) => kirim<SiswaBaris>('/siswa', body);
export const hapusSiswa = (id: string) => hapus<null>(`/siswa/${id}`);
