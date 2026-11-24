import type { JenjangSlug } from './auth';
import type { StatusKonten } from './pos';

export const TINGKAT_PRESTASI_LIST = ['KABUPATEN', 'PROVINSI', 'NASIONAL', 'INTERNASIONAL'] as const;
export type TingkatPrestasi = (typeof TINGKAT_PRESTASI_LIST)[number];

export interface PrestasiItem {
  id: string;
  judul: string;
  nama_peraih: string;
  slug_jenjang: JenjangSlug;
  kode_jenjang: string;
  tingkat: TingkatPrestasi;
  tahun: number;
  tanggal: string | null;
  ringkasan: string;
  foto_url: string | null;
  status: StatusKonten;
  created_at: string;
  updated_at: string;
}

export interface CreatePrestasiRequest {
  judul: string;
  nama_peraih: string;
  slug_jenjang: JenjangSlug;
  tingkat: TingkatPrestasi;
  tahun: number;
  tanggal?: string | null;
  ringkasan?: string;
  foto_url?: string | null;
  status?: StatusKonten;
}

export type UpdatePrestasiRequest = Partial<CreatePrestasiRequest>;
