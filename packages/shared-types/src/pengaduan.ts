import type { Jenjang } from './tenant';

/** Tujuan pengaduan sesuai CHECK constraint `ck_pengaduan_tujuan` di database. */
export const TUJUAN_PENGADUAN_LIST = ['BK', 'ADMIN', 'YAYASAN'] as const;
export type TujuanPengaduan = (typeof TUJUAN_PENGADUAN_LIST)[number];

/** Prioritas pengaduan (GAP-07; kolom `prioritas` VarChar(10), bawaan `NORMAL`). */
export const PRIORITAS_PENGADUAN_LIST = ['RENDAH', 'NORMAL', 'TINGGI', 'DARURAT'] as const;
export type PrioritasPengaduan = (typeof PRIORITAS_PENGADUAN_LIST)[number];

/** Status penanganan pengaduan (GAP-07; kolom `status` VarChar(15), bawaan `BARU`). */
export const STATUS_PENGADUAN_LIST = ['BARU', 'DIPROSES', 'SELESAI', 'DITUTUP'] as const;
export type StatusPengaduan = (typeof STATUS_PENGADUAN_LIST)[number];

/** Tipe respon pada linimasa pengaduan (kolom `tipe_respon` VarChar(15), bawaan `BALASAN`). */
export const TIPE_RESPON_PENGADUAN_LIST = ['BALASAN', 'INTERNAL', 'ESKALASI'] as const;
export type TipeResponPengaduan = (typeof TIPE_RESPON_PENGADUAN_LIST)[number];

/** Tipe respon yang boleh dikirim lewat `POST /pengaduan/:id/respon` (`ESKALASI` khusus endpoint `/eskalasi`). */
export const TIPE_RESPON_INPUT_LIST = ['BALASAN', 'INTERNAL'] as const;
export type TipeResponInput = (typeof TIPE_RESPON_INPUT_LIST)[number];

/** Daftar saran kategori jenis pengaduan untuk dropdown UI (GAP-07; kolom `jenis_pengaduan` VarChar(30)). */
export const JENIS_PENGADUAN_LIST = ['AKADEMIK', 'FASILITAS', 'PERUNDUNGAN', 'KEUANGAN', 'DISIPLIN', 'LAINNYA'] as const;
export type JenisPengaduan = (typeof JENIS_PENGADUAN_LIST)[number];

/**
 * Ringkasan satu pengaduan (`GET /pengaduan`, `GET /pengaduan/saya`, `GET /pengaduan/yayasan`).
 * - `jenjang` selalu diisi agar YAY-06 (GAP-23) bisa membuka detail/balasan dengan header `X-Jenjang` milik pengaduan.
 * - Jika `is_anonim` bernilai `true`, server tidak pernah mengirim `id_pelapor` atau `nama_pelapor` ke penangan (`null`).
 */
export interface PengaduanItem {
  id: string;
  jenjang: Jenjang;
  jenis_pengaduan: string;
  tujuan_pengaduan: TujuanPengaduan;
  subjek: string;
  isi_pengaduan: string;
  prioritas: PrioritasPengaduan;
  status: StatusPengaduan;
  is_anonim: boolean;
  sudah_dieskalasi: boolean;
  id_pelapor: string | null;
  nama_pelapor: string | null;
  id_penanganan: string | null;
  nama_penanganan: string | null;
  jumlah_respon: number;
  created_at: string;
  updated_at: string;
}

/** Satu entri linimasa respon pengaduan (`GET /pengaduan/:id`, `POST /pengaduan/:id/respon`). */
export interface PengaduanResponItem {
  id: string;
  id_pengaduan: string;
  id_responder: string;
  nama_responder: string | null;
  isi_respon: string;
  tipe_respon: TipeResponPengaduan;
  created_at: string;
}

/** Detail lengkap pengaduan beserta linimasa respon (`GET /pengaduan/:id`). */
export interface PengaduanDetail extends PengaduanItem {
  respon: PengaduanResponItem[];
}

export interface CreatePengaduanRequest {
  jenis_pengaduan: string;
  tujuan_pengaduan: TujuanPengaduan;
  subjek: string;
  isi_pengaduan: string;
  prioritas?: PrioritasPengaduan;
  is_anonim?: boolean;
}

export interface ListPengaduanQuery {
  q?: string;
  status?: StatusPengaduan;
  tujuan?: TujuanPengaduan;
  prioritas?: PrioritasPengaduan;
  page?: number;
  limit?: number;
}

export interface ListPengaduanYayasanQuery {
  jenjang?: Jenjang;
  q?: string;
  status?: StatusPengaduan;
  prioritas?: PrioritasPengaduan;
  page?: number;
  limit?: number;
}

export interface CreateResponPengaduanRequest {
  isi_respon: string;
  tipe_respon?: TipeResponInput;
}

export interface UpdateStatusPengaduanRequest {
  status: StatusPengaduan;
  prioritas?: PrioritasPengaduan;
  id_penanganan?: string | null;
}

export interface EskalasiPengaduanRequest {
  alasan: string;
}
