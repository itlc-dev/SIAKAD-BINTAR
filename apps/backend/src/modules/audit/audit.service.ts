import { Injectable } from '@nestjs/common';
import type { Prisma as JenjangPrisma } from '../../generated/jenjang';

export interface AuditEntry {
  id_user: string;
  aksi: string;
  modul: string;
  tabel_target: string;
  id_record_target: string;
  data_sebelum?: unknown;
  data_sesudah?: unknown;
  ip_address?: string;
  user_agent?: string;
}

const KUNCI_RAHASIA = /password|passwd|token|secret|nik|penghasilan/i;

/** Hilangkan nilai rahasia sebelum disimpan. CLAUDE.md §4: jangan catat password, token, atau NIK. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, KUNCI_RAHASIA.test(k) ? '[DISEMBUNYIKAN]' : redact(v)]),
    );
  }
  return value;
}

/**
 * Satu-satunya cara menulis audit_log (LP-07, S5). Dipanggil DI DALAM $transaction client jenjang agar atomik
 * dengan perubahan datanya: `await this.audit.log(tx, {...})`. Kolom mengikuti erd.md §2.1; belum diuji ke
 * database karena tabelnya menunggu Vasha (H2-H3).
 */
@Injectable()
export class AuditService {
  async log(tx: JenjangPrisma.TransactionClient, e: AuditEntry): Promise<void> {
    const sebelum = e.data_sebelum === undefined ? null : JSON.stringify(redact(e.data_sebelum));
    const sesudah = e.data_sesudah === undefined ? null : JSON.stringify(redact(e.data_sesudah));
    await tx.$executeRaw`
      INSERT INTO schema_yayasan.audit_log
        (id_user, aksi, modul, tabel_target, id_record_target, data_sebelum, data_sesudah, ip_address, user_agent)
      VALUES (${e.id_user}::uuid, ${e.aksi}, ${e.modul}, ${e.tabel_target}, ${e.id_record_target}::uuid,
              ${sebelum}::jsonb, ${sesudah}::jsonb, ${e.ip_address ?? null}, ${e.user_agent ?? null})`;
  }
}
