import 'reflect-metadata';
import { UnprocessableEntityException } from '@nestjs/common';
import { ROLES } from '../../common/guards/access';
import { AuditController } from './audit.controller';
import { AuditService, redact, uraiBatasWaktu } from './audit.service';

describe('redact', () => {
  it('menyembunyikan password, token, dan NIK, termasuk yang bersarang', () => {
    const hasil = redact({ nama: 'Budi', password: 'x', nested: { nik: '123', refresh_token: 'y', aman: 1 }, daftar: [{ NIK: '9' }] });
    expect(hasil).toEqual({
      nama: 'Budi',
      password: '[DISEMBUNYIKAN]',
      nested: { nik: '[DISEMBUNYIKAN]', refresh_token: '[DISEMBUNYIKAN]', aman: 1 },
      daftar: [{ NIK: '[DISEMBUNYIKAN]' }],
    });
  });
});

describe('uraiBatasWaktu', () => {
  it('mengubah YYYY-MM-DD menjadi awal dan akhir hari WIB (+07:00) dan menolak tanggal fiktif', () => {
    expect(uraiBatasWaktu('2026-11-23', false, 'dari').toISOString()).toBe('2026-11-22T17:00:00.000Z');
    expect(uraiBatasWaktu('2026-11-23', true, 'sampai').toISOString()).toBe('2026-11-23T16:59:59.999Z');
    expect(() => uraiBatasWaktu('2026-02-31', false, 'dari')).toThrow(UnprocessableEntityException);
    expect(() => uraiBatasWaktu('bukan-tanggal', false, 'dari')).toThrow(UnprocessableEntityException);
  });
});

describe('AuditService (BUG-075)', () => {
  it('catat menyaring nilai rahasia dan menerima id_user null (mis. login gagal user tak dikenal)', async () => {
    const panggilan: unknown[][] = [];
    const yayasan = { $executeRaw: async (...args: unknown[]) => { panggilan.push(args); return 1; } };
    const svc = new AuditService({ yayasan } as never);
    await svc.catat({
      id_user: null,
      aksi: 'LOGIN_GAGAL',
      modul: 'auth',
      tabel_target: 'users',
      data_sesudah: { username: 'hantu', password: 'rahasia' },
      ip_address: '10.0.0.1',
      user_agent: 'jest',
    });
    expect(panggilan).toHaveLength(1);
    const params = panggilan[0]!.slice(1);
    expect(params[0]).toBeNull();
    expect(params[1]).toBe('LOGIN_GAGAL');
    expect(String(params[6])).toContain('[DISEMBUNYIKAN]');
    expect(String(params[6])).not.toContain('rahasia');
  });

  it('daftar menyusun filter modul, aksi, tabel_target, id_user, rentang waktu, dan paginasi', async () => {
    let argsTangkap: Record<string, unknown> = {};
    const tgl = new Date('2026-11-23T08:00:00.000Z');
    const yayasan = {
      auditLog: {
        findMany: async (a: Record<string, unknown>) => {
          argsTangkap = a;
          return [{
            id: 'al-1', id_user: 'u-1', aksi: 'LOGIN_BERHASIL', modul: 'auth', tabel_target: 'users', id_record_target: 'u-1',
            data_sebelum: null, data_sesudah: { username: 'budi' }, ip_address: '1.1.1.1', user_agent: 'Edge', created_at: tgl,
            user: { username: 'budi', nama_lengkap: 'Budi' },
          }];
        },
        count: async () => 1,
      },
    };
    const svc = new AuditService({ yayasan } as never);
    const res = await svc.daftar({ modul: 'auth', aksi: 'LOGIN_BERHASIL', tabel_target: 'users', dari: '2026-11-23', sampai: '2026-11-23', page: 2, limit: 10 });
    expect(argsTangkap.skip).toBe(10);
    expect(argsTangkap.take).toBe(10);
    expect(argsTangkap.where).toMatchObject({
      modul: 'auth',
      aksi: 'LOGIN_BERHASIL',
      tabel_target: 'users',
      created_at: { gte: new Date('2026-11-22T17:00:00.000Z'), lte: new Date('2026-11-23T16:59:59.999Z') },
    });
    expect(res.data[0]).toMatchObject({ id: 'al-1', username: 'budi', nama_lengkap: 'Budi', aksi: 'LOGIN_BERHASIL', created_at: tgl.toISOString() });
    expect(res.meta).toEqual({ page: 2, limit: 10, total: 1, total_pages: 1 });
  });

  it('daftar menolak rentang sampai < dari (422)', async () => {
    const svc = new AuditService({ yayasan: {} } as never);
    await expect(svc.daftar({ dari: '2026-11-24', sampai: '2026-11-23' })).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('PRM-01 / K-02: GET /audit-log memberi akses baca ke DEVELOPER dan SUPER_ADMIN', () => {
    const roles: string[] = Reflect.getMetadata(ROLES, AuditController.prototype.daftar) ?? [];
    expect(roles).toContain('DEVELOPER');
    expect(roles).toContain('SUPER_ADMIN');
  });
});
