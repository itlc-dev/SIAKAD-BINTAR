import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { UnprocessableEntityException } from '@nestjs/common';
import { ROLES } from '../../common/guards/access';
import { AuditController } from './audit.controller';
import { TABEL_KE_INFO } from './audit-kamus';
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
      userRole: {
        findMany: async () => [{ id_user: 'u-1', role: { nama_role: 'ADMIN_JENJANG' } }],
      },
    };
    const svc = new AuditService({ yayasan } as never);
    const res = await svc.daftar({ modul: 'auth', aksi: 'LOGIN_BERHASIL', tabel_target: 'users', dari: '2026-11-23', sampai: '2026-11-23', page: 2, limit: 10 });
    expect(argsTangkap.skip).toBe(10);
    expect(argsTangkap.take).toBe(10);
    expect(argsTangkap.where).toMatchObject({
      aksi: 'LOGIN_BERHASIL',
      tabel_target: 'users',
      created_at: { gte: new Date('2026-11-22T17:00:00.000Z'), lte: new Date('2026-11-23T16:59:59.999Z') },
      AND: [{ OR: [{ modul: { in: ['auth'] } }, { tabel_target: { in: ['refresh_tokens', 'riwayat_reset_sandi'] } }] }],
    });
    expect(res.data[0]).toMatchObject({
      id: 'al-1',
      username: 'budi',
      nama_lengkap: 'Budi',
      aksi: 'LOGIN_BERHASIL',
      modul_domain: 'auth',
      label_aksi: 'Login Berhasil',
      role_pelaku: ['ADMIN_JENJANG'],
      created_at: tgl.toISOString(),
    });
    expect(res.data[0]!.ringkasan).toContain('Login berhasil');
    expect(res.meta).toEqual({ page: 2, limit: 10, total: 1, total_pages: 1 });
  });

  it('BUG-04 / AUD-05: filter modul domain keuangan mencakup shift_kasir & tagihan_spp; filter q tidak memakai ILIKE pada audit_log; unit menyaring schema_*', async () => {
    let argsTangkap: Record<string, unknown> = {};
    const tgl = new Date('2026-11-25T05:00:00.000Z');
    const yayasan = {
      user: {
        findMany: async () => [{ id: 'u-2' }],
      },
      auditLog: {
        findMany: async (a: Record<string, unknown>) => {
          argsTangkap = a;
          return [{
            id: 'al-2', id_user: 'u-2', aksi: 'UPDATE', modul: 'schema_smp', tabel_target: 'tagihan_spp', id_record_target: 'tag-1',
            data_sebelum: { status_tagihan: 'BELUM_BAYAR' },
            data_sesudah: { status_tagihan: 'LUNAS', id_siswa: 'sis-1' },
            ip_address: '10.0.0.5', user_agent: null, created_at: tgl,
            user: { username: 'kasir1', nama_lengkap: 'Rina' },
          }];
        },
        count: async () => 1,
      },
      userRole: {
        findMany: async () => [{ id_user: 'u-2', role: { nama_role: 'KASIR' } }],
      },
    };
    const manager = {
      jenjang: () => ({
        siswa: { findMany: async () => [{ id: 'sis-1', nama_lengkap: 'Ahmad Fauzi', nis: '2026001' }] },
      }),
    };
    const svc = new AuditService({ yayasan } as never, undefined, manager as never);
    const res = await svc.daftar({ unit: 'SMP', modul: 'keuangan', q: 'rina' });

    expect(argsTangkap.where).toMatchObject({
      AND: [
        { modul: 'schema_smp' },
        { OR: [{ modul: { in: ['keuangan', 'kasir'] } }, { tabel_target: { in: ['tagihan_spp', 'pembayaran', 'shift_kasir', 'riwayat_override_kasir'] } }] },
        { OR: [{ id_user: { in: ['u-2'] } }] },
      ],
    });
    expect(JSON.stringify(argsTangkap.where)).not.toContain('contains');
    expect(res.data[0]).toMatchObject({
      unit_jenjang: 'SMP',
      modul_domain: 'keuangan',
      label_tabel: 'Tagihan Siswa',
      label_target: 'Ahmad Fauzi (NIS 2026001)',
      role_pelaku: ['KASIR'],
    });
    expect(res.data[0]!.ringkasan).toContain('Ahmad Fauzi');
  });

  it('audit-kamus mencakup 100% seluruh tabel pada SQL jenjang/35_audit.sql dan yayasan/35_audit.sql', () => {
    const root = resolve(process.cwd(), '../..');
    const sqlJenjang = readFileSync(join(root, 'database/sql/jenjang/35_audit.sql'), 'utf8');
    const sqlYayasan = readFileSync(join(root, 'database/sql/yayasan/35_audit.sql'), 'utf8');
    const semua = new Set<string>();
    for (const s of [sqlJenjang, sqlYayasan]) {
      const blokDo = s.slice(s.indexOf('DO $$'));
      for (const arr of blokDo.matchAll(/ARRAY\[([\s\S]*?)\]/g)) {
        for (const item of arr[1]!.matchAll(/'([a-z0-9_]+)'/g)) {
          semua.add(item[1]!);
        }
      }
    }
    expect(semua.size).toBeGreaterThan(50);
    const hilang = [...semua].filter((tabel) => !TABEL_KE_INFO.has(tabel));
    expect(hilang).toEqual([]);
  });

  it('daftar menolak rentang sampai < dari (422)', async () => {
    const svc = new AuditService({ yayasan: {} } as never);
    await expect(svc.daftar({ dari: '2026-11-24', sampai: '2026-11-23' })).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('PRM-01 / K-02: GET /audit-log memberi akses baca ke DEVELOPER, SUPER_ADMIN, dan YAYASAN', () => {
    const roles: string[] = Reflect.getMetadata(ROLES, AuditController.prototype.daftar) ?? [];
    expect(roles).toContain('DEVELOPER');
    expect(roles).toContain('SUPER_ADMIN');
    expect(roles).toContain('YAYASAN');
  });
});
