import { ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { CmsUserMe } from '@bintar-cms/types';
import type { PrismaService } from '../../prisma/prisma.service';
import { UpdateProgramDto } from './program.dto';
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
    hero_foto_url: null,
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

  it('menyimpan pembaruan dan penghapusan hero_foto_url program jenjang', async () => {
    let savedData: Record<string, unknown> = {};
    const mockPrisma = {
      programJenjang: {
        findUnique: async () => sdRow,
        update: async (args: { data: Record<string, unknown> }) => {
          savedData = args.data;
          return { ...sdRow, ...args.data };
        },
      },
      pengaturanSekolah: {
        updateMany: async () => ({ count: 1 }),
      },
      $transaction: async <T>(ops: Promise<T>[]) => Promise.all(ops),
    } as unknown as PrismaService;

    const svc = new ProgramService(mockPrisma);
    const admin: CmsUserMe = {
      id: 'u0',
      username: 'superadmin',
      email: 'admin@sekolah.sch.id',
      nama_lengkap: 'Super Admin',
      role: 'SUPER_ADMIN',
      jenjang_slug: null,
      aktif: true,
    };

    const updated = await svc.ubah('sd', { hero_foto_url: '/uploads/sd-baru.jpg' }, admin);
    expect(savedData.hero_foto_url).toBe('/uploads/sd-baru.jpg');
    expect(updated.hero_foto_url).toBe('/uploads/sd-baru.jpg');

    const cleared = await svc.ubah('sd', { hero_foto_url: null }, admin);
    expect(savedData.hero_foto_url).toBeNull();
    expect(cleared.hero_foto_url).toBeNull();
  });

  it('meloloskan payload simpan program dari CMS pada validasi whitelist DTO (hero_foto_url null/isi & kontak kosong)', async () => {
    const payload = {
      nama: 'Sekolah Dasar',
      judul: 'Sekolah Dasar Bina Taruna',
      ringkas: 'Ringkas',
      hero_foto_url: null,
      tujuan: 'Tujuan',
      butir_tujuan: ['Butir 1'],
      peminatan: [],
      galeri: [],
      brosur_url: null,
      brosur_nama: null,
      brosur_ukuran: null,
      operator_nama: '',
      operator_wa: '',
      operator_email: '',
    };

    const opts = { whitelist: true, forbidNonWhitelisted: true };
    const dtoNull = plainToInstance(UpdateProgramDto, payload);
    expect(await validate(dtoNull, opts)).toHaveLength(0);
    expect(dtoNull.hero_foto_url).toBeNull();

    const dtoFilled = plainToInstance(UpdateProgramDto, {
      ...payload,
      hero_foto_url: '/uploads/hero-sd.jpg',
    });
    expect(await validate(dtoFilled, opts)).toHaveLength(0);
    expect(dtoFilled.hero_foto_url).toBe('/uploads/hero-sd.jpg');
  });
});
