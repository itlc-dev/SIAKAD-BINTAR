export const TIPE_POS_LIST = ['BERITA', 'PENGUMUMAN', 'ARTIKEL', 'PRESTASI'] as const;
export type TipePos = (typeof TIPE_POS_LIST)[number];

export const STATUS_KONTEN_LIST = ['DRAFT', 'TERBIT', 'ARSIP'] as const;
export type StatusKonten = (typeof STATUS_KONTEN_LIST)[number];

export interface PosItem {
  id: string;
  slug: string;
  tipe: TipePos;
  judul: string;
  ringkasan: string;
  isi: string;
  penulis: string;
  waktu_baca: string | null;
  sampul_url: string | null;
  disematkan: boolean;
  berlaku_sampai: string | null;
  status: StatusKonten;
  published_at: string | null;
  id_penulis_user: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreatePosRequest {
  slug?: string;
  tipe: TipePos;
  judul: string;
  ringkasan: string;
  isi: string;
  penulis: string;
  waktu_baca?: string | null;
  sampul_url?: string | null;
  disematkan?: boolean;
  berlaku_sampai?: string | null;
  status?: StatusKonten;
}

export type UpdatePosRequest = Partial<CreatePosRequest>;
