import type { JenjangSlug, TemaJenjang } from './auth';

export interface ItemPeminatan {
  nama: string;
  keterangan: string;
}

export interface ItemGaleri {
  url: string;
  keterangan: string;
}

export interface ProgramJenjang {
  id: string;
  slug: JenjangSlug;
  kode: string;
  tema_jenjang: TemaJenjang;
  nama: string;
  judul: string;
  ringkas: string;
  hero_foto_url: string | null;
  tujuan: string;
  butir_tujuan: string[];
  peminatan: ItemPeminatan[];
  galeri: ItemGaleri[];
  brosur_url: string | null;
  brosur_nama: string | null;
  brosur_ukuran: string | null;
  brosur_preview_url: string | null;
  operator_nama: string;
  operator_wa: string;
  operator_email: string;
  urutan: number;
  updated_at: string;
  boleh_ubah?: boolean;
}

export type UpdateProgramRequest = Partial<
  Omit<ProgramJenjang, 'id' | 'slug' | 'kode' | 'tema_jenjang' | 'urutan' | 'updated_at' | 'boleh_ubah'>
>;
