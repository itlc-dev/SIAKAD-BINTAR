import type { AbsensiHarianBaris, AbsensiMapelBaris, RekapAbsensi } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  bolehBukti, dariServer, dariServerMapel, jumlahBerubah, jumlahBerubahMapel, keBody, keBodyMapel, labelJam, MAKS_BYTE_BUKTI, perluPerhatian,
  periksaBerkasBukti, ringkasan, selisihHari, tandaiSemuaHadir, urutRekap, warnaTerisi,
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
  const mapel = (id: string, status: AbsensiMapelBaris['status_kehadiran'] = null, alasan: string | null = null): AbsensiMapelBaris => ({
    id_siswa: id, nomor_urut: null, nis: null, nama_lengkap: id, id: status ? `m-${id}` : null, status_kehadiran: status, alasan,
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
