export interface TonggakSejarah {
  tahun: string;
  judul: string;
  deskripsi: string;
}

export interface ItemFaq {
  pertanyaan: string;
  jawaban: string;
}

export interface PengaturanSekolah {
  id: number;
  nama_yayasan: string;
  subjudul_yayasan: string;
  nama_singkat: string;
  tagline: string;
  logo_url: string;
  hero_judul: string;
  hero_subjudul: string;
  hero_foto_url: string;
  tentang_judul: string;
  tentang_foto_url: string;
  tentang_paragraf: string[];
  visi: string;
  misi: string[];
  sejarah: TonggakSejarah[];
  sejarah_foto_url: string;
  faq: ItemFaq[];
  email: string;
  nomor_admin: string;
  alamat: string;
  jam_layanan: string;
  peta_embed_url: string | null;
  tampil_ppdb: boolean;
  ppdb_teks_bilah: string;
  ppdb_judul_cta: string;
  ppdb_deskripsi_cta: string;
  url_ppdb: string;
  url_lacak_ppdb: string;
  url_siakad: string;
  sosial_whatsapp: string;
  sosial_facebook: string;
  sosial_instagram: string;
  sosial_youtube: string;
  sosial_tiktok: string;
  perlu_publikasi: boolean;
  updated_at: string;
}

export type UpdatePengaturanRequest = Partial<
  Omit<PengaturanSekolah, 'id' | 'perlu_publikasi' | 'updated_at'>
>;
