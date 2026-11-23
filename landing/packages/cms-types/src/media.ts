export const KATEGORI_MEDIA_LIST = ['GAMBAR', 'BROSUR'] as const;
export type KategoriMedia = (typeof KATEGORI_MEDIA_LIST)[number];

export interface MediaItem {
  id: string;
  nama_asli: string;
  nama_simpan: string;
  mime_type: string;
  ukuran_byte: number;
  kategori: KategoriMedia;
  url_publik: string;
  id_pengunggah: string | null;
  created_at: string;
}
