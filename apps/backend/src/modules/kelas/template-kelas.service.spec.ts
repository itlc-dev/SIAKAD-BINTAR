import { ConflictException, NotFoundException } from '@nestjs/common';
import { formatNamaKelas, type Jenjang } from '@siakad/shared-types';
import { TemplateKelasService } from './template-kelas.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;
const aktor = { id: 'u-1', roles: ['ADMIN_JENJANG'] };
const tgl = new Date('2026-11-28T00:00:00.000Z');

function tenant(jenjang: Jenjang, tabel: Baris) {
  const tx = { ...tabel };
  return { jenjang, db: tx, transaksi: async (_a: unknown, fn: (t: Baris) => Promise<unknown>) => fn(tx) };
}

describe('formatNamaKelas', () => {
  it('membentuk nama kelas non-SMK dan SMK', () => {
    expect(formatNamaKelas('7', 'A')).toBe('Kelas 7 A');
    expect(formatNamaKelas('1', 'Unggulan', null)).toBe('Kelas 1 Unggulan');
    expect(formatNamaKelas('10', '1', 'tkr')).toBe('Kelas 10 TKR 1');
    expect(formatNamaKelas('11', 'A', 'AKL')).toBe('Kelas 11 AKL A');
    expect(formatNamaKelas('', 'A')).toBe('');
    expect(formatNamaKelas('7', '   ')).toBe('');
  });
});

describe('TemplateKelasService', () => {
  it('list mengurutkan urutan lalu nama_template dan mendukung filter is_active', async () => {
    const kueri: Baris[] = [];
    const templateKelas = {
      findMany: async (q: Baris) => {
        kueri.push(q);
        return [{ id: 't-1', nama_template: 'A', urutan: 1, is_active: true, created_at: tgl, updated_at: tgl }];
      },
    };
    const svc = new TemplateKelasService(tenant('SMP', { templateKelas }) as never);
    const r = await svc.list({ is_active: true });
    expect(kueri[0]).toEqual({ where: { is_active: true }, orderBy: [{ urutan: 'asc' }, { nama_template: 'asc' }] });
    expect(r.data).toEqual([{ id: 't-1', nama_template: 'A', urutan: 1, is_active: true, created_at: tgl.toISOString(), updated_at: tgl.toISOString() }]);
  });

  it('buat menyimpan template baru dan menolak duplikat (case-insensitive) dengan 409', async () => {
    const svcOk = new TemplateKelasService(tenant('SMP', {
      templateKelas: {
        findFirst: async () => null,
        create: async (a: Baris) => ({ id: 't-1', is_active: true, created_at: tgl, updated_at: tgl, ...a.data }),
      },
    }) as never);
    const r = await svcOk.buat({ nama_template: 'Unggulan', urutan: 5 }, aktor);
    expect(r.data).toMatchObject({ nama_template: 'Unggulan', urutan: 5, is_active: true });
    expect(r.message).toBe('Template kelas dibuat');

    const svcDup = new TemplateKelasService(tenant('SMP', {
      templateKelas: { findFirst: async () => ({ id: 't-0' }) },
    }) as never);
    await expect(svcDup.buat({ nama_template: 'unggulan' }, aktor)).rejects.toBeInstanceOf(ConflictException);
  });

  it('ubah menolak 404 bila tidak ada, 409 bila nama bentrok, dan memperbarui data sah', async () => {
    const lama = { id: 't-1', nama_template: 'A', urutan: 1, is_active: true, created_at: tgl, updated_at: tgl };
    await expect(new TemplateKelasService(tenant('SMP', { templateKelas: { findUnique: async () => null } }) as never).ubah('t-x', { urutan: 2 }, aktor))
      .rejects.toBeInstanceOf(NotFoundException);

    await expect(new TemplateKelasService(tenant('SMP', {
      templateKelas: { findUnique: async () => lama, findFirst: async () => ({ id: 't-2' }) },
    }) as never).ubah('t-1', { nama_template: 'B' }, aktor)).rejects.toBeInstanceOf(ConflictException);

    const svc = new TemplateKelasService(tenant('SMP', {
      templateKelas: {
        findUnique: async () => lama,
        findFirst: async () => null,
        update: async (a: Baris) => ({ ...lama, ...a.data }),
      },
    }) as never);
    const res = await svc.ubah('t-1', { nama_template: 'A1', urutan: 3, is_active: false }, aktor);
    expect(res.data).toMatchObject({ nama_template: 'A1', urutan: 3, is_active: false });
  });

  it('hapus menolak 404 bila tidak ada dan menghapus bila ada', async () => {
    let dihapus = false;
    await expect(new TemplateKelasService(tenant('SMP', { templateKelas: { findUnique: async () => null } }) as never).hapus('t-x', aktor))
      .rejects.toBeInstanceOf(NotFoundException);
    const res = await new TemplateKelasService(tenant('SMP', {
      templateKelas: { findUnique: async () => ({ id: 't-1' }), delete: async () => { dihapus = true; } },
    }) as never).hapus('t-1', aktor);
    expect(dihapus).toBe(true);
    expect(res.message).toBe('Template kelas dihapus');
  });
});
