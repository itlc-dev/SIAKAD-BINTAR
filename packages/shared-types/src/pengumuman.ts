// Kontrak modul Papan Pengumuman Sederhana (F5-21 / R13 / N10, schema_yayasan.pengumuman).
import type { Jenjang } from './tenant';

export const KATEGORI_PENGUMUMAN_LIST = ['UMUM', 'AKADEMIK', 'KEUANGAN', 'KEGIATAN', 'PENTING'] as const;
export type KategoriPengumuman = (typeof KATEGORI_PENGUMUMAN_LIST)[number];

export const TARGET_PERAN_PENGUMUMAN_LIST = ['SEMUA', 'GURU', 'SISWA', 'ORANG_TUA'] as const;
export type TargetPeranPengumuman = (typeof TARGET_PERAN_PENGUMUMAN_LIST)[number];

export const STATUS_PENGUMUMAN_LIST = ['DRAFT', 'TERBIT', 'ARSIP'] as const;
export type StatusPengumuman = (typeof STATUS_PENGUMUMAN_LIST)[number];

export interface PengumumanItem {
  id: string;
  judul: string;
  isi: string;
  kategori: KategoriPengumuman;
  target_peran: TargetPeranPengumuman;
  /** `null` = berlaku untuk seluruh yayasan. */
  kode_jenjang: Jenjang | null;
  /** Opsional: bila terisi, pengumuman khusus rombel tertentu pada `kode_jenjang` tersebut. */
  id_rombel: string | null;
  nama_rombel: string | null;
  disematkan: boolean;
  status: StatusPengumuman;
  dipublikasikan_pada: string | null;
  kedaluwarsa_pada: string | null;
  dibuat_oleh: string | null;
  nama_pembuat: string | null;
  created_at: string;
  updated_at: string;
}

export interface ListPengumumanQuery {
  kategori?: KategoriPengumuman;
  target_peran?: TargetPeranPengumuman;
  /** Hanya dipakai oleh pengelola (mode kelola); pembaca biasa selalu hanya melihat `TERBIT`. */
  status?: StatusPengumuman;
  /** `'YAYASAN'` untuk pengumuman yayasan saja, atau kode jenjang (`SD`..`SMKBM`). */
  jenjang?: Jenjang | 'YAYASAN';
  /** Jika `true` dan `jenjang` unit diisi, hanya tampilkan pengumuman khusus unit itu (tanpa pengumuman umum yayasan). */
  khusus_jenjang?: boolean;
  id_rombel?: string;
  /** Jika `true` dan pemanggil adalah pengelola, tampilkan semua status (`DRAFT`/`TERBIT`/`ARSIP`) & yang sudah kedaluwarsa. */
  kelola?: boolean;
  q?: string;
  page?: number;
  limit?: number;
}

export interface CreatePengumumanRequest {
  judul: string;
  isi: string;
  kategori?: KategoriPengumuman;
  target_peran?: TargetPeranPengumuman;
  /** `null` atau tidak dikirim = seluruh yayasan (khusus SUPER_ADMIN). */
  kode_jenjang?: Jenjang | null;
  /** Hanya boleh diisi bila `kode_jenjang` terisi. */
  id_rombel?: string | null;
  disematkan?: boolean;
  status?: StatusPengumuman;
  kedaluwarsa_pada?: string | null;
}

export interface UpdatePengumumanRequest {
  judul?: string;
  isi?: string;
  kategori?: KategoriPengumuman;
  target_peran?: TargetPeranPengumuman;
  kode_jenjang?: Jenjang | null;
  id_rombel?: string | null;
  disematkan?: boolean;
  status?: StatusPengumuman;
  kedaluwarsa_pada?: string | null;
}
