import { Injectable } from '@nestjs/common';
import type { Jenjang, PegawaiLintasJenjang, Role } from '@siakad/shared-types';
import { paged } from '../../common/api-result';
import { SYSTEM_USER_ID } from '../../common/decorators/aktor.decorator';
import { TenantPrisma } from '../../prisma/tenant-prisma.service';
import type { ListPegawaiQueryDto } from './guru.dto';

/** Role yang menandai seseorang sebagai pegawai (bukan siswa atau orang tua). */
const ROLE_PEGAWAI: Role[] = ['ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS', 'GURU_BK', 'STAF_TU', 'KASIR', 'BENDAHARA'];

@Injectable()
export class PegawaiService {
  constructor(private readonly tenant: TenantPrisma) {}

  /**
   * Pegawai yang punya akses ke lebih dari satu jenjang. Sumber: user_jenjang_access (schema_yayasan, `erd.md`
   * D1). Route yayasan: tanpa X-Jenjang, jadi hanya memakai client yayasan.
   */
  async lintasJenjang(q: ListPegawaiQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const db = this.tenant.yayasan;
    const kelompok = await db.userJenjangAccess.groupBy({
      by: ['id_user'],
      where: {
        user: {
          deleted_at: null,
          id: { not: SYSTEM_USER_ID },
          user_roles: { some: { role: { nama_role: { in: ROLE_PEGAWAI } } } },
        },
      },
      _count: { _all: true },
      having: { id_user: { _count: { gt: 1 } } },
    });
    const where = {
      id: { in: kelompok.map((k) => k.id_user), not: SYSTEM_USER_ID },
      deleted_at: null,
      user_roles: { some: { role: { nama_role: { in: ROLE_PEGAWAI } } } },
      ...(q.q ? { nama_lengkap: { contains: q.q, mode: 'insensitive' as const } } : {}),
    };
    const [rows, total] = await Promise.all([
      db.user.findMany({
        where,
        select: {
          id: true,
          username: true,
          nama_lengkap: true,
          email: true,
          user_jenjang_access: { select: { unit_jenjang: { select: { kode_jenjang: true } } } },
          user_roles: { select: { role: { select: { nama_role: true } }, unit_jenjang: { select: { kode_jenjang: true } } } },
        },
        orderBy: [{ nama_lengkap: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.user.count({ where }),
    ]);
    const data: PegawaiLintasJenjang[] = rows.map((u) => ({
      id_user: u.id,
      username: u.username,
      nama_lengkap: u.nama_lengkap,
      email: u.email,
      jenjang: u.user_jenjang_access.map((a) => a.unit_jenjang.kode_jenjang as Jenjang).sort(),
      roles: u.user_roles.map((r) => ({ role: r.role.nama_role as Role, jenjang: (r.unit_jenjang?.kode_jenjang ?? null) as Jenjang | null })),
    }));
    return paged(data, page, limit, total);
  }
}
