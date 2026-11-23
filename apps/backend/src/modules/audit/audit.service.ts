import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { AuditLogBaris } from '@siakad/shared-types';
import { paged } from '../../common/api-result';
import type { Prisma as JenjangPrisma } from '../../generated/jenjang';
import type { Prisma as YayasanPrisma } from '../../generated/yayasan';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { ListAuditLogQueryDto } from './audit.dto';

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

/** Entri audit tingkat aplikasi (mis. login berhasil/gagal): id_user dan id_record_target boleh null bila akun tidak ada. */
export interface AuditCatatEntry {
  id_user?: string | null;
  aksi: string;
  modul: string;
  tabel_target?: string | null;
  id_record_target?: string | null;
  data_sebelum?: unknown;
  data_sesudah?: unknown;
  ip_address?: string | null;
  user_agent?: string | null;
}

const KUNCI_RAHASIA = /password|passwd|token|secret|nik|penghasilan/i;
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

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

/** Urai parameter `dari`/`sampai`: `YYYY-MM-DD` menjadi awal/akhir hari WIB (+07:00), selain itu ISO-8601. */
export function uraiBatasWaktu(nilai: string, akhirHari: boolean, field: 'dari' | 'sampai'): Date {
  const iso = POLA_TANGGAL.test(nilai) ? `${nilai}T${akhirHari ? '23:59:59.999' : '00:00:00.000'}+07:00` : nilai;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    throw new UnprocessableEntityException([{ field, message: `Format tanggal ${field} tidak valid (gunakan YYYY-MM-DD atau ISO-8601)` }]);
  }
  if (POLA_TANGGAL.test(nilai)) {
    // Tolak tanggal fiktif seperti 2026-02-31 yang diam-diam digeser oleh Date.
    const wib = new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
    if (wib !== nilai) throw new UnprocessableEntityException([{ field, message: `Tanggal ${field} tidak valid` }]);
  }
  return d;
}

/**
 * Pencatatan dan pembacaan `schema_yayasan.audit_log` (LP-07, BUG-075).
 * Perubahan baris tabel dicatat trigger `35_audit.sql` (jenjang dan yayasan); `catat()` dipakai kejadian aplikasi non-DML
 * seperti `LOGIN_BERHASIL` dan `LOGIN_GAGAL`. Nilai rahasia selalu disaring `redact()` sebelum disimpan.
 */
@Injectable()
export class AuditService {
  constructor(private readonly tenant: TenantPrisma) {}

  async log(tx: JenjangPrisma.TransactionClient, e: AuditEntry): Promise<void> {
    const sebelum = e.data_sebelum === undefined ? null : JSON.stringify(redact(e.data_sebelum));
    const sesudah = e.data_sesudah === undefined ? null : JSON.stringify(redact(e.data_sesudah));
    await tx.$executeRaw`
      INSERT INTO schema_yayasan.audit_log
        (id_user, aksi, modul, tabel_target, id_record_target, data_sebelum, data_sesudah, ip_address, user_agent)
      VALUES (${e.id_user}::uuid, ${e.aksi}, ${e.modul}, ${e.tabel_target}, ${e.id_record_target}::uuid,
              ${sebelum}::jsonb, ${sesudah}::jsonb, ${e.ip_address?.slice(0, 45) ?? null}, ${e.user_agent?.slice(0, 255) ?? null})`;
  }

  /** Catat satu peristiwa langsung ke `schema_yayasan.audit_log` (append-only). Aman menerima id_user null. */
  async catat(e: AuditCatatEntry): Promise<void> {
    const sebelum = e.data_sebelum === undefined ? null : JSON.stringify(redact(e.data_sebelum));
    const sesudah = e.data_sesudah === undefined ? null : JSON.stringify(redact(e.data_sesudah));
    await this.tenant.yayasan.$executeRaw`
      INSERT INTO schema_yayasan.audit_log
        (id_user, aksi, modul, tabel_target, id_record_target, data_sebelum, data_sesudah, ip_address, user_agent)
      VALUES (${e.id_user ?? null}::uuid, ${e.aksi.slice(0, 20)}, ${e.modul.slice(0, 50)}, ${e.tabel_target?.slice(0, 63) ?? null},
              ${e.id_record_target ?? null}::uuid, ${sebelum}::jsonb, ${sesudah}::jsonb,
              ${e.ip_address?.slice(0, 45) ?? null}, ${e.user_agent?.slice(0, 255) ?? null})`;
  }

  /** `GET /audit-log` (SUPER_ADMIN): daftar berpaginasi terbaru dulu dengan filter modul, aksi, tabel, user, dan rentang waktu. */
  async daftar(q: ListAuditLogQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const dari = q.dari ? uraiBatasWaktu(q.dari, false, 'dari') : undefined;
    const sampai = q.sampai ? uraiBatasWaktu(q.sampai, true, 'sampai') : undefined;
    if (dari && sampai && sampai.getTime() < dari.getTime()) {
      throw new UnprocessableEntityException([{ field: 'sampai', message: 'Tanggal sampai tidak boleh sebelum tanggal dari' }]);
    }

    const where: YayasanPrisma.AuditLogWhereInput = {
      ...(q.modul ? { modul: q.modul } : {}),
      ...(q.aksi ? { aksi: q.aksi } : {}),
      ...(q.tabel_target ? { tabel_target: q.tabel_target } : {}),
      ...(q.id_user ? { id_user: q.id_user } : {}),
      ...(dari || sampai ? { created_at: { ...(dari ? { gte: dari } : {}), ...(sampai ? { lte: sampai } : {}) } } : {}),
    };

    const db = this.tenant.yayasan;
    const [rows, total] = await Promise.all([
      db.auditLog.findMany({
        where,
        include: { user: { select: { username: true, nama_lengkap: true } } },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.auditLog.count({ where }),
    ]);

    const data: AuditLogBaris[] = rows.map((r) => ({
      id: r.id,
      id_user: r.id_user,
      username: r.user?.username ?? null,
      nama_lengkap: r.user?.nama_lengkap ?? null,
      aksi: r.aksi,
      modul: r.modul,
      tabel_target: r.tabel_target,
      id_record_target: r.id_record_target,
      data_sebelum: r.data_sebelum,
      data_sesudah: r.data_sesudah,
      ip_address: r.ip_address,
      user_agent: r.user_agent,
      created_at: r.created_at.toISOString(),
    }));
    return paged(data, page, limit, total);
  }
}
