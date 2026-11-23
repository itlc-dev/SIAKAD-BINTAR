/** Kontrak `GET /audit-log` (schema_yayasan, hanya SUPER_ADMIN; API_AND_DB_LOGIC.md §1.2, BUG-075). */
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
}

export interface ListAuditLogQuery {
  modul?: string;
  aksi?: string;
  tabel_target?: string;
  id_user?: string;
  dari?: string;
  sampai?: string;
  page?: number;
  limit?: number;
}
