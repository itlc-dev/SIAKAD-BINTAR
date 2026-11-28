// Kontrak modul Kalender Akademik (F3-12 / R10, schema_yayasan.agenda_kalender).
import type { Jenjang } from './tenant';

export const JENIS_AGENDA_LIST = ['AKADEMIK', 'LIBUR', 'UJIAN', 'KEGIATAN', 'LAINNYA'] as const;
export type JenisAgenda = (typeof JENIS_AGENDA_LIST)[number];

export interface AgendaKalender {
  id: string;
  judul: string;
  deskripsi: string | null;
  jenis: JenisAgenda;
  /** `YYYY-MM-DD`. */
  tgl_mulai: string;
  /** `YYYY-MM-DD`. */
  tgl_selesai: string;
  /** `null` = berlaku untuk seluruh yayasan. */
  kode_jenjang: Jenjang | null;
  tahun_ajaran: string | null;
  warna: string | null;
  dibuat_oleh: string | null;
  nama_pembuat: string | null;
  created_at: string;
  updated_at: string;
}

export interface ListKalenderQuery {
  /** Filter jenis agenda. */
  jenis?: JenisAgenda;
  /** Filter bulan `YYYY-MM` (menampilkan semua agenda yang beririsan dengan bulan tersebut). */
  bulan?: string;
  /** Filter awal rentang `YYYY-MM-DD`. */
  dari?: string;
  /** Filter akhir rentang `YYYY-MM-DD`. */
  sampai?: string;
  /** `'YAYASAN'` untuk agenda yayasan saja, atau kode jenjang (`SD`..`SMKBM`). */
  jenjang?: Jenjang | 'YAYASAN';
  /** Jika `true` dan `jenjang` unit diisi, hanya kembalikan agenda khusus unit tersebut (tanpa agenda umum yayasan). */
  khusus_jenjang?: boolean;
  tahun_ajaran?: string;
  q?: string;
  page?: number;
  limit?: number;
}

export interface CreateAgendaKalenderRequest {
  judul: string;
  deskripsi?: string;
  jenis?: JenisAgenda;
  tgl_mulai: string;
  tgl_selesai: string;
  /** `null` atau tidak dikirim = seluruh yayasan (khusus SUPER_ADMIN). */
  kode_jenjang?: Jenjang | null;
  tahun_ajaran?: string;
  warna?: string;
}

export interface UpdateAgendaKalenderRequest {
  judul?: string;
  deskripsi?: string | null;
  jenis?: JenisAgenda;
  tgl_mulai?: string;
  tgl_selesai?: string;
  kode_jenjang?: Jenjang | null;
  tahun_ajaran?: string | null;
  warna?: string | null;
}
