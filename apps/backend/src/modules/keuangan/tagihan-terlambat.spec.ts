import { keBarisTagihan } from './keuangan.service';

type Baris = Parameters<typeof keBarisTagihan>[0];

const baris = (jatuhTempo: string, status = 'BELUM_BAYAR'): Baris =>
  ({
    id: 'a', id_siswa: 's', id_semester: 'm', bulan: 11,
    nominal_tagihan: 100, nominal_diskon: 0, total_tagihan: 100, total_dibayar: 0, sisa_tagihan: 100,
    tgl_jatuh_tempo: new Date(`${jatuhTempo}T00:00:00Z`), status_tagihan: status,
    siswa: { nama_lengkap: 'X', nis: '1', nisn: '2' }, jenis_tagihan: { nama: 'SPP' },
  }) as unknown as Baris;

describe('keBarisTagihan: status terlambat memakai tanggal WIB (BUG-031)', () => {
  it('00.30 WIB tanggal 19: tagihan jatuh tempo tanggal 18 sudah terlambat', () => {
    // 00.30 WIB 19 Nov = 17.30 UTC 18 Nov
    expect(keBarisTagihan(baris('2026-11-18'), new Date('2026-11-18T17:30:00Z')).terlambat).toBe(true);
  });

  it('jatuh tempo hari ini (WIB) belum terlambat', () => {
    expect(keBarisTagihan(baris('2026-11-19'), new Date('2026-11-18T17:30:00Z')).terlambat).toBe(false);
  });

  it('tagihan lunas tidak pernah terlambat', () => {
    expect(keBarisTagihan(baris('2026-11-01', 'LUNAS'), new Date('2026-11-18T17:30:00Z')).terlambat).toBe(false);
  });
});
