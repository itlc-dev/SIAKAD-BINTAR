export const STATUS_PUBLIKASI_LIST = ['SUKSES', 'GAGAL'] as const;
export type StatusPublikasi = (typeof STATUS_PUBLIKASI_LIST)[number];

export interface RiwayatPublikasiItem {
  id: string;
  id_user: string | null;
  nama_pemicu: string;
  status: StatusPublikasi;
  jumlah_halaman: number;
  durasi_ms: number;
  catatan: string | null;
  created_at: string;
}

export interface RingkasanPublikasi {
  perlu_publikasi: boolean;
  statistik: {
    pos_terbit: number;
    pos_draft: number;
    prestasi_terbit: number;
    fasilitas_aktif: number;
    program_jenjang: number;
    media_total: number;
  };
  publikasi_terakhir: RiwayatPublikasiItem | null;
  riwayat: RiwayatPublikasiItem[];
}
