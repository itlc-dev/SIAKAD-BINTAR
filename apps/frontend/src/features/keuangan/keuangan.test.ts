import type { TagihanBaris } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  CSS_KWITANSI, labelStatusTagihan, namaBulan, rupiah, selisihKas, tagihanBisaDibayar, terbilangRupiah, totalBayar, validasiBayar,
} from './keuangan';

const t = (id: string, status: TagihanBaris['status_tagihan'], jatuhTempo: string) => ({ id, status_tagihan: status, tgl_jatuh_tempo: jatuhTempo }) as TagihanBaris;

describe('keuangan', () => {
  it('rupiah dan nama bulan', () => {
    expect(rupiah(150000)).toBe('Rp 150.000');
    expect(namaBulan('2026-11')).toBe('November 2026');
    expect(namaBulan(null)).toBe('-');
  });

  it('label status tagihan', () => {
    expect(labelStatusTagihan('LUNAS')).toEqual({ teks: 'Lunas', warna: 'success' });
    expect(labelStatusTagihan('BELUM_BAYAR').warna).toBe('danger');
  });

  it('hanya BELUM_BAYAR dan SEBAGIAN yang bisa dibayar, urut jatuh tempo terlama', () => {
    const hasil = tagihanBisaDibayar([t('c', 'BELUM_BAYAR', '2026-12-10'), t('a', 'LUNAS', '2026-07-10'), t('b', 'SEBAGIAN', '2026-11-10')]);
    expect(hasil.map((x) => x.id)).toEqual(['b', 'c']);
  });

  it('validasi bayar: kosong, nol, melebihi sisa', () => {
    expect(validasiBayar([])).toBe('Pilih minimal satu tagihan');
    expect(validasiBayar([{ id_tagihan: 'a', sisa: 100, nominal: 0 }])).toContain('lebih dari 0');
    expect(validasiBayar([{ id_tagihan: 'a', sisa: 100, nominal: 101 }])).toContain('melebihi sisa');
    expect(validasiBayar([{ id_tagihan: 'a', sisa: 100, nominal: 100 }])).toBeNull();
    expect(totalBayar([{ id_tagihan: 'a', sisa: 100, nominal: 40 }, { id_tagihan: 'b', sisa: 100, nominal: 60 }])).toBe(100);
  });

  it('selisih kas saat tutup shift', () => {
    expect(selisihKas(100000, 225000, 325000)).toBe(0);
    expect(selisihKas(100000, 225000, 320000)).toBe(5000);
  });

  it('BUG-073 & PRM-04: terbilang nominal rupiah dan CSS cetak kwitansi 1 halaman A5 landscape dengan QR', () => {
    expect(terbilangRupiah(0)).toBe('Nol rupiah');
    expect(terbilangRupiah(150000)).toBe('Seratus lima puluh ribu rupiah');
    expect(terbilangRupiah(1250000)).toBe('Satu juta dua ratus lima puluh ribu rupiah');
    expect(terbilangRupiah(11500)).toBe('Sebelas ribu lima ratus rupiah');
    expect(CSS_KWITANSI).toContain('@page { size: A5 landscape; margin: 8mm; }');
    expect(CSS_KWITANSI).toContain('.qr-verifikasi');
    expect(CSS_KWITANSI).toContain('.sidebar');
    expect(CSS_KWITANSI).toContain('.modal-backdrop');
    expect(CSS_KWITANSI).toContain('.d-print-none');
    expect(CSS_KWITANSI).toContain('break-inside: avoid');
  });
});
