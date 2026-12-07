import { Injectable, Logger, OnModuleInit, Optional, UnprocessableEntityException } from '@nestjs/common';
import { JENJANG_LIST, type AuditLogBaris, type Jenjang } from '@siakad/shared-types';
import { paged } from '../../common/api-result';
import type { Prisma as JenjangPrisma } from '../../generated/jenjang';
import type { Prisma as YayasanPrisma } from '../../generated/yayasan';
import { PrismaManager } from '../../prisma/prisma-manager.service';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import { QueueService } from '../queue/queue.service';
import {
  bangunRingkasanAudit,
  cariDomainAudit,
  cariTabelDariKata,
  ekstrakLabelTarget,
  ekstrakUnitJenjang,
  LABEL_AKSI_AUDIT,
  modulUntukUnit,
  TABEL_KE_INFO,
} from './audit-kamus';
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
export class AuditService implements OnModuleInit {
  private readonly logAudit = new Logger(AuditService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    @Optional() private readonly queue?: QueueService,
    @Optional() private readonly manager?: PrismaManager,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV !== 'test') {
      void this.siapkanPartisi().catch((e: unknown) =>
        this.logAudit.warn(`Penyiapan partisi audit awal dilewati: ${(e as Error).message}`),
      );
    }
    if (!this.queue) return;
    try {
      await this.queue.jadwalkan('audit-partisi', 24 * 60 * 60 * 1000, () => this.siapkanPartisi());
    } catch (e) {
      this.logAudit.warn(`Gagal menjadwalkan audit-partisi: ${(e as Error).message}`);
    }
  }

  private siapkanPartisi(): Promise<unknown> {
    return this.tenant.yayasan.$queryRaw`SELECT schema_yayasan.fn_siapkan_partisi_audit(3)`;
  }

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

  /** `GET /audit-log` (DEVELOPER & SUPER_ADMIN): daftar berpaginasi terbaru dulu dengan filter partition-safe dan ringkasan manusiawi. */
  async daftar(q: ListAuditLogQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const dari = q.dari ? uraiBatasWaktu(q.dari, false, 'dari') : undefined;
    const sampai = q.sampai ? uraiBatasWaktu(q.sampai, true, 'sampai') : undefined;
    if (dari && sampai && sampai.getTime() < dari.getTime()) {
      throw new UnprocessableEntityException([{ field: 'sampai', message: 'Tanggal sampai tidak boleh sebelum tanggal dari' }]);
    }

    const db = this.tenant.yayasan;
    const andFilter: YayasanPrisma.AuditLogWhereInput[] = [];

    if (q.unit) {
      const { skema, termasukAppYayasan } = modulUntukUnit(q.unit);
      if (termasukAppYayasan) {
        andFilter.push({ OR: [{ modul: skema }, { NOT: { modul: { startsWith: 'schema_' } } }] });
      } else {
        andFilter.push({ modul: skema });
      }
    }

    if (q.modul) {
      const domain = cariDomainAudit(q.modul);
      if (domain) {
        andFilter.push({ OR: [{ modul: { in: domain.modulApp } }, { tabel_target: { in: domain.tabel } }] });
      } else {
        andFilter.push({ modul: q.modul });
      }
    }

    if (q.q) {
      const matchedUsers = db.user?.findMany
        ? await db.user.findMany({
            where: {
              OR: [
                { username: { contains: q.q, mode: 'insensitive' } },
                { nama_lengkap: { contains: q.q, mode: 'insensitive' } },
              ],
            },
            select: { id: true },
            take: 50,
          })
        : [];
      const userIds = matchedUsers.map((u) => u.id);
      const matchedTables = cariTabelDariKata(q.q);
      if (userIds.length === 0 && matchedTables.length === 0) {
        return paged([], page, limit, 0);
      }
      andFilter.push({
        OR: [
          ...(userIds.length > 0 ? [{ id_user: { in: userIds } }] : []),
          ...(matchedTables.length > 0 ? [{ tabel_target: { in: matchedTables } }] : []),
        ],
      });
    }

    const where: YayasanPrisma.AuditLogWhereInput = {
      ...(q.aksi ? { aksi: q.aksi } : {}),
      ...(q.tabel_target ? { tabel_target: q.tabel_target } : {}),
      ...(q.id_user ? { id_user: q.id_user } : {}),
      ...(dari || sampai ? { created_at: { ...(dari ? { gte: dari } : {}), ...(sampai ? { lte: sampai } : {}) } } : {}),
      ...(andFilter.length > 0 ? { AND: andFilter } : {}),
    };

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

    const actorIds = [...new Set(rows.map((r) => r.id_user).filter((id): id is string => Boolean(id)))];
    const rolesMap = new Map<string, string[]>();
    if (actorIds.length > 0 && db.userRole?.findMany) {
      const roleRows = await db.userRole.findMany({
        where: { id_user: { in: actorIds } },
        select: { id_user: true, role: { select: { nama_role: true } } },
      });
      for (const rr of roleRows) {
        const list = rolesMap.get(rr.id_user) ?? [];
        if (!list.includes(rr.role.nama_role)) list.push(rr.role.nama_role);
        rolesMap.set(rr.id_user, list);
      }
    }

    const siswaIdsPerUnit = new Map<Jenjang, Set<string>>();
    for (const r of rows) {
      const unit = ekstrakUnitJenjang(r.modul);
      if (!(JENJANG_LIST as readonly string[]).includes(unit)) continue;
      const jenjang = unit as Jenjang;
      const gabung = {
        ...(r.data_sebelum && typeof r.data_sebelum === 'object' && !Array.isArray(r.data_sebelum) ? (r.data_sebelum as Record<string, unknown>) : {}),
        ...(r.data_sesudah && typeof r.data_sesudah === 'object' && !Array.isArray(r.data_sesudah) ? (r.data_sesudah as Record<string, unknown>) : {}),
      };
      const idSiswa = typeof gabung.id_siswa === 'string' ? gabung.id_siswa
        : (r.tabel_target === 'siswa' && typeof gabung.id === 'string' ? gabung.id : null);
      if (idSiswa) {
        let set = siswaIdsPerUnit.get(jenjang);
        if (!set) {
          set = new Set();
          siswaIdsPerUnit.set(jenjang, set);
        }
        set.add(idSiswa);
      }
    }

    const siswaMapPerUnit = new Map<Jenjang, Map<string, { nama_lengkap: string; nis: string | null }>>();
    if (this.manager && siswaIdsPerUnit.size > 0) {
      await Promise.all(
        [...siswaIdsPerUnit.entries()].map(async ([jenjang, ids]) => {
          try {
            const list = await this.manager!.jenjang(jenjang).siswa.findMany({
              where: { id: { in: [...ids] } },
              select: { id: true, nama_lengkap: true, nis: true },
            });
            siswaMapPerUnit.set(jenjang, new Map(list.map((s) => [s.id, { nama_lengkap: s.nama_lengkap, nis: s.nis }])));
          } catch {
            // Fail-soft bila schema unit belum siap atau siswa terhapus permanen
          }
        }),
      );
    }

    const data: AuditLogBaris[] = rows.map((r) => {
      const unitJenjang = ekstrakUnitJenjang(r.modul);
      const infoApp = r.modul && !r.modul.startsWith('schema_') ? cariDomainAudit(r.modul) : undefined;
      const infoTabel = r.tabel_target ? TABEL_KE_INFO.get(r.tabel_target) : undefined;
      const siswaMap = (JENJANG_LIST as readonly string[]).includes(unitJenjang)
        ? siswaMapPerUnit.get(unitJenjang as Jenjang)
        : undefined;
      const labelTarget = ekstrakLabelTarget(r.tabel_target, r.data_sebelum, r.data_sesudah, siswaMap);
      const kodeAksi = r.aksi.toUpperCase();

      return {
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
        unit_jenjang: unitJenjang,
        modul_domain: infoApp?.domain ?? infoTabel?.domain ?? r.modul ?? 'sistem',
        label_modul: infoApp?.label ?? infoTabel?.labelModul ?? r.modul ?? 'Sistem',
        label_aksi: LABEL_AKSI_AUDIT[kodeAksi] ?? r.aksi,
        label_tabel: infoTabel?.labelTabel ?? r.tabel_target ?? '-',
        label_target: labelTarget,
        ringkasan: bangunRingkasanAudit({
          aksi: r.aksi,
          modul: r.modul,
          tabel_target: r.tabel_target,
          data_sebelum: r.data_sebelum,
          data_sesudah: r.data_sesudah,
          username: r.user?.username ?? null,
          labelTarget,
        }),
        role_pelaku: r.id_user ? (rolesMap.get(r.id_user) ?? []) : [],
      };
    });
    return paged(data, page, limit, total);
  }
}
