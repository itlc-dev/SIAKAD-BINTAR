import { describe, expect, it } from 'vitest';
import { formatJsonAudit, paramAuditLog, waktuAuditWib, warnaAksiAudit } from './audit';

describe('audit log helpers (PRM-01)', () => {
  it('memetakan warna badge sesuai aksi', () => {
    expect(warnaAksiAudit('INSERT')).toBe('success');
    expect(warnaAksiAudit('LOGIN_BERHASIL')).toBe('success');
    expect(warnaAksiAudit('BULK_GENERATE')).toBe('success');
    expect(warnaAksiAudit('UPDATE')).toBe('warning');
    expect(warnaAksiAudit('DELETE')).toBe('danger');
    expect(warnaAksiAudit('LOGIN_GAGAL')).toBe('danger');
    expect(warnaAksiAudit('LAIN')).toBe('info');
  });

  it('memformat waktu WIB dan JSON rapi', () => {
    expect(waktuAuditWib('2026-11-23T11:30:00.000Z')).toContain('WIB');
    expect(waktuAuditWib('tidak-valid')).toBe('tidak-valid');
    expect(formatJsonAudit(null)).toBe('-');
    expect(formatJsonAudit({ a: 1 })).toContain('"a": 1');
  });

  it('paramAuditLog membuang filter kosong dan mempertahankan yang terisi', () => {
    expect(paramAuditLog({ modul: ' auth ', aksi: '', tabel_target: '  ', dari: '2026-11-23', sampai: '', page: 2, limit: 20 })).toEqual({
      modul: 'auth',
      dari: '2026-11-23',
      page: 2,
      limit: 20,
    });
  });
});
