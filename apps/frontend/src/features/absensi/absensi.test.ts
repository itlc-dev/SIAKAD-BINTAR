import type { AbsensiHarianBaris, AbsensiMapelBaris, RekapAbsensi } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  alasanHariLibur, barisKosongMapel, bedaDariHarian, bodySemuaHadir, bolehBukti, dariServer, dariServerMapel, harianBelumDiisi, hariIsoTanggal,
  jumlahBedaHarian, jumlahBerubah, jumlahBerubahMapel, jumlahBisaDisalin, keBody, keBodyMapel, labelJam, MAKS_BYTE_BUKTI, perluPerhatian,
  periksaBerkasBukti, ringkasRekapSiswa, ringkasan, salinDariHarian, selisihHari, tandaiSemuaHadir, urutRekap, warnaTerisi,
} from './absensi';

const baris = (id: string, status: AbsensiHarianBaris['status_kehadiran'] = null, keterangan: string | null = null): AbsensiHarianBaris => ({
  id_siswa: id, nomor_urut: null, nis: null, nama_lengkap: id, id: status ? `a-${id}` : null, status_kehadiran: status, keterangan, ada_bukti: false,
});
const SERVER = [baris('s1', 'SAKIT', 'Demam'), baris('s2'), baris('s3')];

describe('isian absensi', () => {
  it('tandai semua hadir hanya mengisi baris yang belum diisi', () => {
    const isi = tandaiSemuaHadir(dariServer(SERVER));
    expect(isi.s1?.status).toBe('SAKIT');
    expect(isi.s2?.status).toBe('HADIR');
    expect(ringkasan(isi)).toEqual({ HADIR: 2, SAKIT: 1, IZIN: 0, ALPHA: 0, belum: 0 });
  });

  it('baris belum diisi tidak dikirim; keterangan kosong menjadi null', () => {
    const isi = dariServer(SERVER);
    isi.s2 = { status: 'ALPHA', keterangan: '  ' };
    expect(keBody(isi)).toEqual([
      { id_siswa: 's1', status_kehadiran: 'SAKIT', keterangan: 'Demam' },
      { id_siswa: 's2', status_kehadiran: 'ALPHA', keterangan: null },
    ]);
    expect(ringkasan(isi).belum).toBe(1);
  });

  it('jumlahBerubah membandingkan dengan data server', () => {
    const isi = dariServer(SERVER);
    expect(jumlahBerubah(isi, SERVER)).toBe(0);
    isi.s1 = { status: 'SAKIT', keterangan: 'Demam tinggi' };
    isi.s3 = { status: 'HADIR', keterangan: '' };
    expect(jumlahBerubah(isi, SERVER)).toBe(2);
  });

  it('selisihHari', () => {
    expect(selisihHari('2026-11-06', '2026-11-14')).toBe(-8);
    expect(selisihHari('2026-11-15', '2026-11-14')).toBe(1);
  });
});

describe('rekap', () => {
  const r = (nama: string, alpha: number, persen: number) => ({ nama_lengkap: nama, total_alpha: alpha, persentase_kehadiran: persen }) as RekapAbsensi;
  it('urut alpha terbanyak lalu nama; di bawah 80% perlu perhatian', () => {
    expect(urutRekap([r('Budi', 1, 95), r('Ani', 3, 70), r('Citra', 3, 85)]).map((x) => x.nama_lengkap)).toEqual(['Ani', 'Citra', 'Budi']);
    expect(perluPerhatian(r('Ani', 3, 79.99))).toBe(true);
    expect(perluPerhatian(r('Ani', 3, 80))).toBe(false);
  });
});

describe('bukti sakit/izin', () => {
  it('hanya catatan SAKIT atau IZIN yang sudah tersimpan dan tidak sedang diubah', () => {
    const sakit = baris('s1', 'SAKIT');
    const izin = baris('s2', 'IZIN');
    const hadir = baris('s3', 'HADIR');
    const belum = baris('s4');
    const isian = dariServer([sakit, izin, hadir, belum]);
    expect(bolehBukti(sakit, isian)).toBe(true);
    expect(bolehBukti(izin, isian)).toBe(true);
    expect(bolehBukti(hadir, isian)).toBe(false);
    expect(bolehBukti(belum, isian)).toBe(false);
  });

  it('status diubah di layar tetapi belum disimpan = belum boleh unggah', () => {
    const sakit = baris('s1', 'SAKIT');
    const isian = { ...dariServer([sakit]), s1: { status: 'HADIR' as const, keterangan: '' } };
    expect(bolehBukti(sakit, isian)).toBe(false);
  });

  it('berkas: PDF, JPEG, PNG sampai 10 MB; selain itu, kosong, atau terlalu besar ditolak', () => {
    expect(periksaBerkasBukti({ type: 'application/pdf', size: 1024 })).toBeNull();
    expect(periksaBerkasBukti({ type: 'image/jpeg', size: MAKS_BYTE_BUKTI })).toBeNull();
    expect(periksaBerkasBukti({ type: 'image/png', size: 1 })).toBeNull();
    expect(periksaBerkasBukti({ type: 'image/gif', size: 1024 })).toMatch(/PDF, JPEG, atau PNG/);
    expect(periksaBerkasBukti({ type: 'application/pdf', size: 0 })).toMatch(/kosong/);
    expect(periksaBerkasBukti({ type: 'application/pdf', size: MAKS_BYTE_BUKTI + 1 })).toMatch(/10 MB/);
  });
});

describe('buku mapel (ADM-54, KEP-25)', () => {
  const mapel = (
    id: string, status: AbsensiMapelBaris['status_kehadiran'] = null, alasan: string | null = null, harian: AbsensiMapelBaris['status_harian'] = null,
  ): AbsensiMapelBaris => ({
    id_siswa: id, nomor_urut: null, nis: null, nama_lengkap: id, id: status ? `m-${id}` : null, status_kehadiran: status, alasan, status_harian: harian,
  });
  const SERVER_MAPEL = [mapel('s1', 'IZIN', 'Lomba'), mapel('s2'), mapel('s3')];

  it('alasan dari server menjadi teks isian; belum diisi tetap null', () => {
    const isi = dariServerMapel(SERVER_MAPEL);
    expect(isi.s1).toEqual({ status: 'IZIN', keterangan: 'Lomba' });
    expect(isi.s2).toEqual({ status: null, keterangan: '' });
  });

  it('body hanya baris berstatus, alasan dirapikan dan kosong menjadi null', () => {
    const isi = { ...dariServerMapel(SERVER_MAPEL), s2: { status: 'HADIR' as const, keterangan: '   ' }, s1: { status: 'SAKIT' as const, keterangan: ' Demam ' } };
    expect(keBodyMapel(isi)).toEqual([
      { id_siswa: 's1', status_kehadiran: 'SAKIT', alasan: 'Demam' },
      { id_siswa: 's2', status_kehadiran: 'HADIR', alasan: null },
    ]);
  });

  it('menghitung baris yang berubah dibanding server (status atau alasan)', () => {
    const isi = dariServerMapel(SERVER_MAPEL);
    expect(jumlahBerubahMapel(isi, SERVER_MAPEL)).toBe(0);
    expect(jumlahBerubahMapel({ ...isi, s1: { status: 'IZIN', keterangan: 'Lomba OSN' }, s3: { status: 'ALPHA', keterangan: '' } }, SERVER_MAPEL)).toBe(2);
  });

  it('label jam dan warna kemajuan pengisian', () => {
    expect(labelJam({ jam_ke: 3, jam_mulai: '09:00', jam_selesai: '09:40' })).toBe('Jam ke-3 (09:00-09:40)');
    expect(warnaTerisi(0, 30)).toBe('secondary');
    expect(warnaTerisi(12, 30)).toBe('warning');
    expect(warnaTerisi(30, 30)).toBe('success');
  });
});

describe('salin dari absensi harian (ADM-54, KEP-25)', () => {
  const m = (id: string, status: AbsensiMapelBaris['status_kehadiran'], harian: AbsensiMapelBaris['status_harian']): AbsensiMapelBaris => ({
    id_siswa: id, nomor_urut: null, nis: null, nama_lengkap: id, id: status ? `m-${id}` : null, status_kehadiran: status, alasan: null, status_harian: harian,
  });
  // s1: harian HADIR, s2: harian SAKIT, s3: harian belum diisi, s4: mapel sudah tersimpan IZIN (harian HADIR)
  const BARIS = [m('s1', null, 'HADIR'), m('s2', null, 'SAKIT'), m('s3', null, null), m('s4', 'IZIN', 'HADIR')];

  it('hanya baris belum diisi dengan harian terisi yang disalin; belum diisi di harian tetap belum diisi', () => {
    const isi = salinDariHarian(dariServerMapel(BARIS), BARIS);
    expect(isi.s1?.status).toBe('HADIR');
    expect(isi.s2?.status).toBe('SAKIT');
    expect(isi.s3?.status).toBeNull();
  });

  it('presensi mapel yang sudah ada tidak ditimpa, dan alasan tidak ikut disalin', () => {
    const isi = salinDariHarian(dariServerMapel(BARIS), BARIS);
    expect(isi.s4).toEqual({ status: 'IZIN', keterangan: '' });
    expect(isi.s2?.keterangan).toBe('');
    // pilihan yang baru diketik guru (belum disimpan) juga tidak ditimpa
    const diketik = { ...dariServerMapel(BARIS), s1: { status: 'ALPHA' as const, keterangan: 'Bolos' } };
    expect(salinDariHarian(diketik, BARIS).s1).toEqual({ status: 'ALPHA', keterangan: 'Bolos' });
  });

  it('salin berulang idempoten; jumlah yang bisa disalin turun menjadi nol', () => {
    const awal = dariServerMapel(BARIS);
    expect(jumlahBisaDisalin(awal, BARIS)).toBe(2);
    const sekali = salinDariHarian(awal, BARIS);
    expect(salinDariHarian(sekali, BARIS)).toEqual(sekali);
    expect(jumlahBisaDisalin(sekali, BARIS)).toBe(0);
  });

  it('tidak mengubah isian asli (fungsi murni)', () => {
    const awal = dariServerMapel(BARIS);
    const salinan = JSON.parse(JSON.stringify(awal));
    salinDariHarian(awal, BARIS);
    expect(awal).toEqual(salinan);
  });

  it('beda dari harian hanya bila keduanya terisi dan berlainan; yang disalin tanpa diubah bukan beda', () => {
    const sekali = salinDariHarian(dariServerMapel(BARIS), BARIS);
    expect(jumlahBedaHarian(sekali, BARIS)).toBe(1); // hanya s4 (mapel IZIN vs harian HADIR)
    const ubah = { ...sekali, s1: { status: 'IZIN' as const, keterangan: 'Lomba' } };
    expect(bedaDariHarian(BARIS[0]!, ubah)).toBe(true);
    expect(bedaDariHarian(BARIS[2]!, { ...ubah, s3: { status: 'HADIR' as const, keterangan: '' } })).toBe(false); // harian kosong
    expect(jumlahBedaHarian(ubah, BARIS)).toBe(2);
  });

  it('harian belum diisi sama sekali dikenali; daftar kosong bukan "belum diisi"', () => {
    expect(harianBelumDiisi([m('a', null, null), m('b', null, null)])).toBe(true);
    expect(harianBelumDiisi(BARIS)).toBe(false);
    expect(harianBelumDiisi([])).toBe(false);
  });

  it('"Semua Hadir" di daftar jam: hanya baris yang belum punya catatan mapel, tanpa alasan', () => {
    expect(barisKosongMapel(BARIS).map((b) => b.id_siswa)).toEqual(['s1', 's2', 's3']);
    expect(bodySemuaHadir(BARIS)).toEqual([
      { id_siswa: 's1', status_kehadiran: 'HADIR', alasan: null },
      { id_siswa: 's2', status_kehadiran: 'HADIR', alasan: null },
      { id_siswa: 's3', status_kehadiran: 'HADIR', alasan: null },
    ]);
    expect(bodySemuaHadir([m('x', 'ALPHA', 'HADIR')])).toEqual([]);
  });
});

describe('penjaga hari libur (BUG-118) dan ringkasan siswa (BUG-092)', () => {
  it('menolak hari Minggu dan hari tanpa slot pelajaran', () => {
    expect(hariIsoTanggal('2026-11-22')).toBe(7);
    expect(hariIsoTanggal('2026-11-23')).toBe(1);
    expect(alasanHariLibur('2026-11-22', undefined)).toMatch(/hari Minggu/);
    const slot = [
      { hari: 1 as const, jenis: 'PELAJARAN' as const },
      { hari: 6 as const, jenis: 'ISTIRAHAT' as const },
    ];
    expect(alasanHariLibur('2026-11-23', slot)).toBeNull();
    expect(alasanHariLibur('2026-11-21', slot)).toMatch(/Sabtu/);
    expect(alasanHariLibur('2026-11-23', undefined)).toBeNull();
  });

  it('ringkasRekapSiswa menjumlahkan rekap bulanan siswa dan mengembalikan null bila kosong', () => {
    expect(ringkasRekapSiswa([])).toBeNull();
    const r = ringkasRekapSiswa([
      { total_hadir: 10, total_sakit: 1, total_izin: 0, total_alpha: 1, total_hari_efektif: 12 } as RekapAbsensi,
      { total_hadir: 8, total_sakit: 0, total_izin: 1, total_alpha: 0, total_hari_efektif: 9 } as RekapAbsensi,
    ]);
    expect(r).toEqual({ hadir: 18, sakit: 1, izin: 1, alpha: 1, hariEfektif: 21, persentase: 85.71 });
  });
});
