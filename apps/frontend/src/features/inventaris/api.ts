import type {
  Aset,
  CreateAsetRequest,
  CreatePemeliharaanRequest,
  KategoriAset,
  ListAsetQuery,
  ListPemeliharaanQuery,
  PemeliharaanAset,
  Ruangan,
  Staf,
  UpdateAsetRequest,
} from '@siakad/shared-types';
import { ambil, hapus, kirim, ubah } from '../../lib/api-client';

/** Endpoint modul `inventaris` untuk Aset & Pemeliharaan (ADM-34 / Gelombang 1 N2). */
export const daftarAset = (q: ListAsetQuery) => ambil<Aset[]>('/inventaris/aset', { params: q });
export const detailAset = (id: string) => ambil<Aset>(`/inventaris/aset/${id}`);
export const buatAset = (body: CreateAsetRequest) => kirim<Aset>('/inventaris/aset', body);
export const ubahAset = (id: string, body: UpdateAsetRequest) => ubah<Aset>(`/inventaris/aset/${id}`, body);
export const hapusAset = (id: string) => hapus<null>(`/inventaris/aset/${id}`);

export const daftarPemeliharaan = (idAset: string, q?: ListPemeliharaanQuery) =>
  ambil<PemeliharaanAset[]>(`/inventaris/aset/${idAset}/pemeliharaan`, { params: q });
export const catatPemeliharaan = (idAset: string, body: CreatePemeliharaanRequest) =>
  kirim<PemeliharaanAset>(`/inventaris/aset/${idAset}/pemeliharaan`, body);

/** Referensi dropdown form dan filter (kategori & staf hanya untuk STAF_TU / ADMIN_JENJANG). */
export const daftarKategoriAset = () => ambil<KategoriAset[]>('/inventaris/kategori', { params: { page: 1, limit: 100 } });
export const daftarRuanganInventaris = () => ambil<Ruangan[]>('/inventaris/ruangan', { params: { page: 1, limit: 100 } });
export const daftarStafInventaris = () => ambil<Staf[]>('/staf', { params: { page: 1, limit: 100 } });
