import { describe, expect, it } from 'vitest';
import { formatJsonAudit, paramAuditLog, ringkasUserAgent, susunDiffAudit, waktuAuditWib, warnaAksiAudit } from './audit';

describe('audit log helpers (PRM-01, BUG-04, UX-05)', () => {
  it('memetakan warna badge sesuai aksi', () => {
    expect(warnaAksiAudit('INSERT')).toBe('success');
    expect(warnaAksiAudit('LOGIN_BERHASIL')).toBe('success');
    expect(warnaAksiAudit('BULK_GENERATE')).toBe('success');
    expect(warnaAksiAudit('UPDATE')).toBe('warning');
    expect(warnaAksiAudit('GANTI_TAHUN_AJARAN')).toBe('warning');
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

  it('paramAuditLog membuang filter kosong dan mempertahankan unit, modul, q, serta rentang waktu', () => {
    expect(paramAuditLog({ unit: 'SMP', modul: ' keuangan ', aksi: '', q: ' budi ', dari: '2026-11-23', sampai: '', page: 2, limit: 20 })).toEqual({
      unit: 'SMP',
      modul: 'keuangan',
      q: 'budi',
      dari: '2026-11-23',
      page: 2,
      limit: 20,
    });
  });

  it('susunDiffAudit menyusun diff terstruktur, menyembunyikan updated_at/_konteks/alasan, dan meringkas User-Agent', () => {
    expect(ringkasUserAgent('Mozilla/5.0 (Windows NT 10.0) Chrome/130.0.0.0')).toBe('Chrome · Windows');
    expect(ringkasUserAgent(null)).toContain('Sistem');

    const diff = susunDiffAudit({
      data_sebelum: { status_tagihan: 'BELUM_BAYAR', sisa_tagihan: '250000', updated_at: '2026-11-01T00:00:00Z' },
      data_sesudah: { status_tagihan: 'LUNAS', sisa_tagihan: '0', updated_at: '2026-11-02T00:00:00Z', alasan: 'Pelunasan kasir', _konteks: { x: 1 } },
    });
    expect(diff.mode).toBe('DIFF');
    expect(diff.alasan).toBe('Pelunasan kasir');
    expect(diff.baris.map((b) => b.kolom)).toEqual(['status_tagihan', 'sisa_tagihan']);
    expect(diff.baris[1]).toMatchObject({ sebelum: 'Rp 250.000', sesudah: 'Rp 0', berubah: true });

    const baru = susunDiffAudit({ data_sebelum: null, data_sesudah: { username: 'budi' } });
    expect(baru.mode).toBe('BARU_SAJA');
    expect(baru.baris).toHaveLength(1);
    expect(baru.baris[0]?.sebelum).toBe('-');
  });
});
