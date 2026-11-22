import type { ListAuditLogQuery } from '@siakad/shared-types';

/** Pilihan filter aksi umum di layar Audit Log (YAY-06 / ADM-56, PRM-01). */
export const AKSI_AUDIT_PILIHAN = ['INSERT', 'UPDATE', 'DELETE', 'LOGIN_BERHASIL', 'LOGIN_GAGAL', 'BULK_GENERATE'] as const;

/** Pilihan filter modul umum di layar Audit Log. */
export const MODUL_AUDIT_PILIHAN = [
  'auth', 'user', 'guru', 'staf', 'siswa', 'kelas', 'kurikulum', 'jadwal', 'absensi', 'penilaian', 'rapor', 'ujian', 'keuangan', 'kasir',
] as const;

/** Warna badge CoreUI berdasarkan aksi audit. */
export function warnaAksiAudit(aksi: string): 'success' | 'warning' | 'danger' | 'info' | 'secondary' {
  switch (aksi.toUpperCase()) {
    case 'INSERT':
    case 'LOGIN_BERHASIL':
    case 'BULK_GENERATE':
      return 'success';
    case 'UPDATE':
      return 'warning';
    case 'DELETE':
    case 'LOGIN_GAGAL':
      return 'danger';
    default:
      return 'info';
  }
}

/** Format waktu ISO menjadi tampilan tanggal & jam WIB (`23 Nov 2026, 18.30.12 WIB`). */
export function waktuAuditWib(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  return `${new Date(t).toLocaleString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta',
  })} WIB`;
}

/** Format JSON rapi untuk pratinjau `data_sebelum`/`data_sesudah` di modal detail audit log. */
export function formatJsonAudit(data: unknown): string {
  if (data === null || data === undefined) return '-';
  try {
    return JSON.stringify(data, null, 2);
  } catch {
    return String(data);
  }
}

/** Bentuk parameter query bersih untuk `GET /audit-log` (membuang nilai kosong). */
export function paramAuditLog(filter: {
  modul: string; aksi: string; tabel_target: string; dari: string; sampai: string; page: number; limit: number;
}): ListAuditLogQuery {
  return {
    ...(filter.modul.trim() ? { modul: filter.modul.trim() } : {}),
    ...(filter.aksi.trim() ? { aksi: filter.aksi.trim() } : {}),
    ...(filter.tabel_target.trim() ? { tabel_target: filter.tabel_target.trim() } : {}),
    ...(filter.dari.trim() ? { dari: filter.dari.trim() } : {}),
    ...(filter.sampai.trim() ? { sampai: filter.sampai.trim() } : {}),
    page: filter.page,
    limit: filter.limit,
  };
}
