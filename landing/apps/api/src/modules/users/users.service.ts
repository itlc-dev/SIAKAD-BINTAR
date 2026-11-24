import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CmsRole, CmsUserMe, CmsUserRow, JenjangSlug } from '@bintar-cms/types';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import type { CreateCmsUserDto, UpdateCmsUserDto, UsersQueryDto } from './users.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private mapRow(row: {
    id: string;
    username: string;
    email: string;
    nama_lengkap: string;
    role: string;
    jenjang_slug: string | null;
    aktif: boolean;
    created_at: Date;
    updated_at: Date;
  }): CmsUserRow {
    return {
      ...row,
      role: row.role as CmsRole,
      jenjang_slug: (row.jenjang_slug as JenjangSlug | null) ?? null,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    };
  }

  async daftar(q: UsersQueryDto): Promise<{ items: CmsUserRow[]; total: number }> {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Record<string, unknown> = {};
    if (q.role) where.role = q.role;
    if (q.q?.trim()) {
      const cari = q.q.trim();
      where.OR = [
        { username: { contains: cari, mode: 'insensitive' } },
        { nama_lengkap: { contains: cari, mode: 'insensitive' } },
        { email: { contains: cari, mode: 'insensitive' } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.cmsUser.findMany({
        where,
        orderBy: [{ role: 'asc' }, { created_at: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.cmsUser.count({ where }),
    ]);

    return { items: rows.map((r) => this.mapRow(r)), total };
  }

  async buat(dto: CreateCmsUserDto): Promise<CmsUserRow> {
    if (dto.role === 'OPERATOR_JENJANG' && !dto.jenjang_slug) {
      throw new BadRequestException('Operator jenjang wajib memilih program jenjang');
    }
    const jenjangSlug = dto.role === 'OPERATOR_JENJANG' ? dto.jenjang_slug ?? null : null;
    const hash = await bcrypt.hash(dto.password, 10);
    const created = await this.prisma.cmsUser.create({
      data: {
        username: dto.username.trim().toLowerCase(),
        email: dto.email.trim().toLowerCase(),
        nama_lengkap: dto.nama_lengkap.trim(),
        password_hash: hash,
        role: dto.role,
        jenjang_slug: jenjangSlug,
        aktif: dto.aktif ?? true,
      },
    });
    return this.mapRow(created);
  }

  async ubah(id: string, dto: UpdateCmsUserDto, actor: CmsUserMe): Promise<CmsUserRow> {
    const existing = await this.prisma.cmsUser.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Pengguna tidak ditemukan');

    const roleBaru = dto.role ?? (existing.role as CmsRole);
    const jenjangBaru =
      roleBaru === 'OPERATOR_JENJANG'
        ? (dto.jenjang_slug !== undefined ? dto.jenjang_slug : (existing.jenjang_slug as JenjangSlug | null))
        : null;
    if (roleBaru === 'OPERATOR_JENJANG' && !jenjangBaru) {
      throw new BadRequestException('Operator jenjang wajib memilih program jenjang');
    }
    if (actor.id === id && dto.aktif === false) {
      throw new ConflictException('Tidak dapat menonaktifkan akun yang sedang digunakan');
    }
    if (existing.role === 'SUPER_ADMIN' && (dto.aktif === false || (dto.role && dto.role !== 'SUPER_ADMIN'))) {
      const jumlahSaAktif = await this.prisma.cmsUser.count({
        where: { role: 'SUPER_ADMIN', aktif: true, id: { not: id } },
      });
      if (jumlahSaAktif === 0) {
        throw new ConflictException('Minimal harus ada satu Super Admin aktif');
      }
    }

    const data: Record<string, unknown> = {
      role: roleBaru,
      jenjang_slug: jenjangBaru,
    };
    if (dto.email !== undefined) data.email = dto.email.trim().toLowerCase();
    if (dto.nama_lengkap !== undefined) data.nama_lengkap = dto.nama_lengkap.trim();
    if (dto.aktif !== undefined) data.aktif = dto.aktif;
    if (dto.password) data.password_hash = await bcrypt.hash(dto.password, 10);

    const updated = await this.prisma.cmsUser.update({ where: { id }, data });
    if (dto.aktif === false || dto.password) {
      await this.prisma.cmsRefreshToken.updateMany({
        where: { id_user: id, revoked_at: null },
        data: { revoked_at: new Date() },
      });
    }
    return this.mapRow(updated);
  }

  async hapus(id: string, actor: CmsUserMe): Promise<void> {
    if (actor.id === id) throw new ConflictException('Tidak dapat menghapus akun sendiri');
    const existing = await this.prisma.cmsUser.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Pengguna tidak ditemukan');
    if (existing.role === 'SUPER_ADMIN') {
      const sisa = await this.prisma.cmsUser.count({
        where: { role: 'SUPER_ADMIN', aktif: true, id: { not: id } },
      });
      if (sisa === 0) throw new ConflictException('Super Admin terakhir tidak dapat dihapus');
    }
    await this.prisma.cmsUser.delete({ where: { id } });
  }
}
