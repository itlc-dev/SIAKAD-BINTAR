import type { JenjangSlug } from './auth';

export interface FasilitasItem {
  id: string;
  judul: string;
  gambar_url: string | null;
  jenjang_slugs: JenjangSlug[];
  urutan: number;
  aktif: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateFasilitasRequest {
  judul: string;
  gambar_url?: string | null;
  jenjang_slugs: JenjangSlug[];
  urutan?: number;
  aktif?: boolean;
}

export type UpdateFasilitasRequest = Partial<CreateFasilitasRequest>;
