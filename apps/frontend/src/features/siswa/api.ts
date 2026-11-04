import { ambil } from '../../lib/api-client';
import type { SiswaBaris } from '../../mocks/siswa';

// SEMENTARA: tipe payload siswa belum ada di shared-types (F2-03, Yosua). Dipakai SiswaBaris dari mocks sampai itu ada.
export type { SiswaBaris };

export interface ListSiswaQuery {
  page: number;
  limit: number;
  search: string;
}

export const daftarSiswa = (q: ListSiswaQuery) => ambil<SiswaBaris[]>('/siswa', { params: q });
