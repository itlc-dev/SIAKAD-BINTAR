import 'reflect-metadata';
import { ROLES } from '../../common/guards/access';
import { KeuanganController } from './keuangan.controller';
import { KeuanganService } from './keuangan.service';

// Baris tabel palsu di test: bentuknya sengaja longgar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Baris = Record<string, any>;

function buat() {
  const panggilan: Baris = {};
  const tagihanSpp = {
    findMany: async (a: Baris) => { panggilan.findMany = a; return []; },
    count: async (a: Baris) => { panggilan.count = a; return 0; },
  };
  const svc = new KeuanganService({ db: { tagihanSpp } } as never);
  return { svc, panggilan };
}

describe('KeuanganService.daftarTagihan: pencarian q', () => {
  it('tanpa q: tidak ada saringan OR', async () => {
    const { svc, panggilan } = buat();
    await svc.daftarTagihan({ status: 'BELUM_BAYAR' });
    expect(panggilan.count.where).toEqual({ status_tagihan: 'BELUM_BAYAR' });
  });

  it('q hanya spasi dianggap kosong', async () => {
    const { svc, panggilan } = buat();
    await svc.daftarTagihan({ q: '   ' });
    expect(panggilan.count.where).toEqual({});
  });

  it('q mencari nama siswa (mengandung), NIS dan NISN (berawalan), dan nama jenis tagihan', async () => {
    const { svc, panggilan } = buat();
    await svc.daftarTagihan({ q: ' budi ' });
    expect(panggilan.count.where.OR).toEqual([
      { siswa: { nama_lengkap: { contains: 'budi', mode: 'insensitive' } } },
      { siswa: { nis: { startsWith: 'budi' } } },
      { siswa: { nisn: { startsWith: 'budi' } } },
      { jenis_tagihan: { nama: { contains: 'budi', mode: 'insensitive' } } },
    ]);
    // Saringan yang sama dipakai daftar dan hitungan total, supaya paginasi cocok.
    expect(panggilan.findMany.where).toEqual(panggilan.count.where);
  });

  it('q digabung dengan status dan id_siswa (AND)', async () => {
    const { svc, panggilan } = buat();
    await svc.daftarTagihan({ q: 'spp', status: 'LUNAS', id_siswa: 's-1' });
    expect(panggilan.count.where).toMatchObject({ id_siswa: 's-1', status_tagihan: 'LUNAS' });
    expect(panggilan.count.where.OR).toHaveLength(4);
  });
});

describe('KeuanganController @Roles (PRM-03 / K-04)', () => {
  const peran = (metode: keyof KeuanganController): string[] =>
    Reflect.getMetadata(ROLES, KeuanganController.prototype[metode] as object) ?? [];

  it('STAF_TU boleh membaca daftar tagihan dan jenis tagihan', () => {
    expect(peran('daftarTagihan')).toContain('STAF_TU');
    expect(peran('daftarJenis')).toContain('STAF_TU');
  });

  it('STAF_TU tidak boleh mengubah jenis tagihan atau men-generate tagihan', () => {
    expect(peran('buatJenis')).not.toContain('STAF_TU');
    expect(peran('ubahJenis')).not.toContain('STAF_TU');
    expect(peran('pratinjauGenerate')).not.toContain('STAF_TU');
    expect(peran('generate')).not.toContain('STAF_TU');
  });
});
