import { describe, expect, it } from 'vitest';
import { jumlahSiswaRincian, judulRincian, kolomKunci, labelKunci, susunPengingat, tampilNilai, tampilPersen } from './dashboard';

describe('tampilPersen', () => {
  it('null = belum ada yang tercatat, ditampilkan "–" (bukan 0%)', () => {
    expect(tampilPersen(null)).toBe('–');
    expect(tampilPersen(0)).toBe('0%');
  });
  it('format Indonesia, maksimal satu desimal', () => {
    expect(tampilPersen(96)).toBe('96%');
    expect(tampilPersen(96.4)).toBe('96,4%');
  });
});

describe('tampilNilai', () => {
  it('dua desimal; kosong "–"', () => {
    expect(tampilNilai(82.5)).toBe('82,50');
    expect(tampilNilai(null)).toBe('–');
    expect(tampilNilai(undefined)).toBe('–');
  });
});

describe('rincian per peminatan atau tingkat', () => {
  it('unit SMK: peminatan; unit lain: tingkat', () => {
    expect(judulRincian('PEMINATAN')).toBe('Rincian per Peminatan');
    expect(judulRincian('TINGKAT')).toBe('Rincian per Tingkat');
    expect(kolomKunci('PEMINATAN')).toBe('Peminatan');
    expect(labelKunci('PEMINATAN', 'TKR')).toBe('TKR');
    expect(labelKunci('TINGKAT', '11')).toBe('Kelas 11');
  });
  it('jumlah siswa seluruh baris', () => {
    expect(jumlahSiswaRincian([{ kunci: 'TKR', siswa: 120, rombel: 4, tercatat: 0, hadir: 0, persen_hadir: null }, { kunci: 'TSM', siswa: 95, rombel: 3, tercatat: 0, hadir: 0, persen_hadir: null }])).toBe(215);
    expect(jumlahSiswaRincian([])).toBe(0);
  });
});

describe('susunPengingat', () => {
  it('semua beres: tidak ada pengingat', () => {
    expect(susunPengingat({ semester_aktif: true, rombel_tanpa_wali: 0 })).toEqual([]);
    expect(susunPengingat({ semester_aktif: true, rombel_tanpa_wali: 0, rapor_menunggu: 0 })).toEqual([]);
  });
  it('semester belum aktif didahulukan, lalu wali kelas (UX-WF-A1)', () => {
    const p = susunPengingat({ semester_aktif: false, rombel_tanpa_wali: 0 });
    expect(p).toEqual([{ kode: 'semester', warna: 'warning', teks: expect.any(String), tautan: '/admin/tahun-ajaran' }]);
    const q = susunPengingat({ semester_aktif: true, rombel_tanpa_wali: 3 });
    expect(q).toEqual([{ kode: 'wali', warna: 'warning', teks: '3 rombel belum punya wali kelas.', tautan: '/admin/rombel' }]);
  });
  it('rapor menunggu hanya muncul bila ada (KS), menaut ke persetujuan rapor', () => {
    const p = susunPengingat({ semester_aktif: true, rombel_tanpa_wali: 0, rapor_menunggu: 12 });
    expect(p).toEqual([{ kode: 'rapor', warna: 'info', teks: '12 rapor menunggu persetujuan.', tautan: '/admin/rapor/persetujuan' }]);
  });
});
