import { ForbiddenException } from '@nestjs/common';
import type { CmsUserMe } from '@bintar-cms/types';
import type { PrismaService } from '../../prisma/prisma.service';
import { ProgramService } from './program.service';

describe('ProgramService RBAC', () => {
  const sdRow = {
    id: 'id-sd',
    slug: 'sd',
    kode: 'SD',
    tema_jenjang: 'SD',
    nama: 'Sekolah Dasar',
    judul: 'SD Bina Taruna',
    ringkas: 'Ringkas',
    tujuan: 'Tujuan',
    butir_tujuan: ['A'],
    peminatan: [],
    galeri: [],
    brosur_url: null,
    brosur_nama: null,
    brosur_ukuran: null,
    brosur_preview_url: null,
    operator_nama: 'Op SD',
    operator_wa: '0812',
    operator_email: 'sd@sekolah.sch.id',
    urutan: 1,
    updated_at: new Date('2026-11-24T00:00:00Z'),
  };

  it('menolak OPERATOR_JENJANG sd saat mengubah program smp dengan 403', async () => {
    const mockPrisma = {} as unknown as PrismaService;
    const svc = new ProgramService(mockPrisma);
    const opSd: CmsUserMe = {
      id: 'u1',
      username: 'operator.sd',
      email: 'sd@sekolah.sch.id',
      nama_lengkap: 'Operator SD',
      role: 'OPERATOR_JENJANG',
      jenjang_slug: 'sd',
      aktif: true,
    };

    await expect(svc.ubah('smp', { ringkas: 'Ubah' }, opSd)).rejects.toThrow(ForbiddenException);
  });

  it('mengizinkan OPERATOR_JENJANG sd mengubah program sd', async () => {
    const mockPrisma = {
      programJenjang: {
        findUnique: async () => sdRow,
        update: async () => ({ ...sdRow, ringkas: 'Diperbarui' }),
      },
      pengaturanSekolah: {
        updateMany: async () => ({ count: 1 }),
      },
      $transaction: async <T>(ops: Promise<T>[]) => Promise.all(ops),
    } as unknown as PrismaService;

    const svc = new ProgramService(mockPrisma);
    const opSd: CmsUserMe = {
      id: 'u1',
      username: 'operator.sd',
      email: 'sd@sekolah.sch.id',
      nama_lengkap: 'Operator SD',
      role: 'OPERATOR_JENJANG',
      jenjang_slug: 'sd',
      aktif: true,
    };

    const res = await svc.ubah('sd', { ringkas: 'Diperbarui' }, opSd);
    expect(res.ringkas).toBe('Diperbarui');
    expect(res.boleh_ubah).toBe(true);
  });
});
