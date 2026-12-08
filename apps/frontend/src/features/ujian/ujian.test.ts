import type { PeriodeUjianBaris, PesertaUjianBaris } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  bagiLembarKartu, CSS_KARTU_UJIAN, ekstrakRombelPeserta, ekstrakRuangPeserta, hapusDariKeranjang, infoTemplateKartu,
  KARTU_PER_HALAMAN_A4, labelStatusKartu, labelStatusPenempatan, namaJenisUjian, parseTabPenempatan, semesterDariTanggal,
  susunLangkahUjian, tahunPelajaranDariTanggal, tambahKeKeranjang,
} from './ujian';

describe('ujian', () => {
  it('hanya kartu reguler dan sementara yang bisa dicetak', () => {
    expect(labelStatusKartu('REGULAR_UNLOCKED').bisaCetak).toBe(true);
    expect(labelStatusKartu('TEMPORARY_OVERRIDE')).toMatchObject({ bisaCetak: true, warna: 'warning' });
    expect(labelStatusKartu('EXPIRED_OVERRIDE').bisaCetak).toBe(false);
    expect(labelStatusKartu('BLOCKED')).toMatchObject({ bisaCetak: false, warna: 'danger' });
  });

  it('nama jenis ujian dan template PAS/PTS (PRM-06 / K-08, tanpa PAT)', () => {
    expect(namaJenisUjian('PTS')).toBe('Penilaian Tengah Semester');
    expect(namaJenisUjian('PAS')).toBe('Penilaian Akhir Semester');
    expect(namaJenisUjian('PAT')).toBe('PAT');
    expect(namaJenisUjian('LAIN')).toBe('LAIN');

    expect(semesterDariTanggal('2026-12-01')).toBe('Ganjil');
    expect(semesterDariTanggal('2027-06-05')).toBe('Genap');
    expect(tahunPelajaranDariTanggal('2026-12-01')).toBe('2026/2027');
    expect(tahunPelajaranDariTanggal('2027-06-05')).toBe('2026/2027');

    expect(infoTemplateKartu('PAS', '2026-12-01')).toEqual({
      adalahPas: true,
      judulUtama: 'KARTU PESERTA PAS',
      subJudul: 'Penilaian Akhir Semester',
      labelSemester: 'Semester Ganjil',
      tahunPelajaran: '2026/2027',
    });
    expect(infoTemplateKartu('PTS', '2027-03-10')).toEqual({
      adalahPas: false,
      judulUtama: 'KARTU PESERTA',
      subJudul: 'Penilaian Tengah Semester',
      labelSemester: 'Semester Genap',
      tahunPelajaran: '2026/2027',
    });
    expect(CSS_KARTU_UJIAN).toContain('.kartu-ujian.kartu-ujian-pas');
  });

  it('BUG-071: CSS cetak kartu memakai A4 margin aman, mempertahankan border luar, break-inside avoid, tanpa position fixed', () => {
    expect(CSS_KARTU_UJIAN).toContain('@page { size: A4; margin: 10mm; }');
    expect(CSS_KARTU_UJIAN).toContain('border: 1px solid #000 !important');
    expect(CSS_KARTU_UJIAN).toContain('break-inside: avoid');
    expect(CSS_KARTU_UJIAN).not.toContain('border: 0');
    expect(CSS_KARTU_UJIAN).not.toContain('position: fixed');
  });

  it('PRM-05: cetak jamak 6 kartu 90 × 80 mm per A4, keranjang tanpa duplikat, dan ekstrak rombel/ruang', () => {
    expect(KARTU_PER_HALAMAN_A4).toBe(6);
    expect(bagiLembarKartu([1, 2, 3, 4, 5, 6, 7])).toEqual([[1, 2, 3, 4, 5, 6], [7]]);
    expect(CSS_KARTU_UJIAN).toContain('.kartu-ujian.kartu-ujian-jamak { width: 90mm; height: 80mm; }');
    expect(CSS_KARTU_UJIAN).toContain('grid-template-columns: repeat(2, 90mm)');
    expect(CSS_KARTU_UJIAN).toContain('break-after: page');

    const k1 = tambahKeKeranjang([], [
      { id_siswa: 's1', nama_lengkap: 'Ani', nis: '1', nama_rombel: '7-A' },
      { id_siswa: 's2', nama_lengkap: 'Budi', nis: '2', nama_rombel: '7-A' },
    ]);
    const k2 = tambahKeKeranjang(k1, [{ id_siswa: 's1', nama_lengkap: 'Ani', nis: '1', nama_rombel: '7-A' }]);
    expect(k2).toHaveLength(2);
    expect(hapusDariKeranjang(k2, 's1').map((x) => x.id_siswa)).toEqual(['s2']);

    const peserta = [
      { id_rombel: 'r2', nama_rombel: '7-B', id_ruang_ujian: 'ru1', nama_ruangan: 'Ruang 1' },
      { id_rombel: 'r1', nama_rombel: '7-A', id_ruang_ujian: 'ru1', nama_ruangan: 'Ruang 1' },
      { id_rombel: 'r1', nama_rombel: '7-A', id_ruang_ujian: 'ru2', nama_ruangan: 'Ruang 2' },
    ] as PesertaUjianBaris[];
    expect(ekstrakRombelPeserta(peserta)).toEqual([
      { id: 'r1', nama: '7-A', jumlah: 2 },
      { id: 'r2', nama: '7-B', jumlah: 1 },
    ]);
    expect(ekstrakRuangPeserta(peserta)).toEqual([
      { id: 'ru1', nama: 'Ruang 1', jumlah: 2 },
      { id: 'ru2', nama: 'Ruang 2', jumlah: 1 },
    ]);
  });

  it('susunLangkahUjian & parseTabPenempatan: tautan valid tanpa /cetak-kartu, tab sinkron, dan status ramah dibaca', () => {
    const periode = {
      id: 'per-1',
      jenis_ujian: 'PAS',
      is_active: true,
      jumlah_jadwal: 6,
      status_penempatan: 'DRAFT',
    } as PeriodeUjianBaris;

    const langkah = susunLangkahUjian(periode, { jumlahSesi: 2, jumlahRuang: 4 });
    expect(langkah.map((l) => l.to)).toEqual([
      '/admin/ujian/periode?id_periode=per-1',
      '/admin/ujian/penempatan?id_periode=per-1&tab=sesi',
      '/admin/ujian/penempatan?id_periode=per-1&tab=penempatan',
      '/admin/ujian/kartu?id_periode=per-1',
    ]);
    for (const l of langkah) {
      expect(l.to).not.toContain('cetak-kartu');
      expect(l.labelAksesTerkunci).toBeTruthy();
    }
    expect(susunLangkahUjian(null).map((l) => l.to)).toEqual([
      '/admin/ujian/periode',
      '/admin/ujian/penempatan?tab=sesi',
      '/admin/ujian/penempatan?tab=penempatan',
      '/admin/ujian/kartu',
    ]);
    expect(langkah[2]?.ringkas).toBe('Draft · siap diumumkan');
    expect(labelStatusPenempatan('BELUM')).toBe('Belum dibuat');
    expect(labelStatusPenempatan('DIUMUMKAN')).toBe('Sudah diumumkan');

    expect(parseTabPenempatan('penempatan')).toBe('penempatan');
    expect(parseTabPenempatan('sesi')).toBe('sesi');
    expect(parseTabPenempatan('asal')).toBe('sesi');
    expect(parseTabPenempatan(null)).toBe('sesi');
  });
});
