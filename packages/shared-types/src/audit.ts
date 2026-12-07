/** Kontrak `GET /audit-log` (schema_yayasan, DEVELOPER & SUPER_ADMIN; API_AND_DB_LOGIC.md §1.2, BUG-075, BUG-04). */
export interface AuditLogBaris {
  id: string;
  id_user: string | null;
  username: string | null;
  nama_lengkap: string | null;
  aksi: string;
  modul: string | null;
  tabel_target: string | null;
  id_record_target: string | null;
  data_sebelum: unknown;
  data_sesudah: unknown;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
  /** Field turunan manusiawi (aditif, backward-compatible). */
  unit_jenjang: string;
  modul_domain: string;
  label_modul: string;
  label_aksi: string;
  label_tabel: string;
  label_target: string | null;
  ringkasan: string;
  role_pelaku: string[];
}

export interface ListAuditLogQuery {
  unit?: string;
  modul?: string;
  aksi?: string;
  tabel_target?: string;
  q?: string;
  id_user?: string;
  dari?: string;
  sampai?: string;
  page?: number;
  limit?: number;
}
