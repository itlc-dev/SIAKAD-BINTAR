import { BadRequestException, NotFoundException } from '@nestjs/common';
import { VerifikasiController } from './verifikasi.controller';
import { buatTokenKwitansi, signTtd } from './ttd.util';

const STO = '22222222-2222-4222-8222-222222222222';
const REC = '11111111-1111-4111-8111-111111111111';

function buat(o: { storage?: Record<string, unknown> | null; rapor?: Record<string, unknown> | null } = {}) {
  const storage = o.storage === undefined ? { jenjang_unit: 'SMP', modul_asal: 'RAPOR', id_record_asal: REC, sha256_hash: 'a'.repeat(64) } : o.storage;
  const rapor = o.rapor === undefined
    ? { nama_lengkap: 'Ani Budi', nis: '2026001', semester: 'Semester Ganjil', tahun_ajaran: '2026/2027', ditandatangani: new Date('2026-11-14T04:00:00Z') }
    : o.rapor;
  const manager = {
    yayasan: { $queryRaw: async () => (storage ? [storage] : []) },
    jenjang: () => ({ $queryRaw: async () => (rapor ? [rapor] : []) }),
  };
  return new VerifikasiController(manager as never);
}

describe('VerifikasiController', () => {
  const lama = process.env.HMAC_SIGNATURE_SECRET;
  beforeEach(() => { process.env.HMAC_SIGNATURE_SECRET = 'rahasia-uji'; });
  afterEach(() => { if (lama === undefined) delete process.env.HMAC_SIGNATURE_SECRET; else process.env.HMAC_SIGNATURE_SECRET = lama; });
  const token = (jenjang = 'SMP', rec = REC) => `${STO}.${signTtd(jenjang, 'RAPOR', rec, STO)}`;

  it('token sah: identitas dokumen, tanggal tanda tangan, dan sha256, TANPA nilai siswa', async () => {
    const r = await buat().periksa(token());
    expect(r.data).toEqual({
      valid: true, jenis_dokumen: 'Rapor', jenjang: 'SMP', nama_siswa: 'Ani Budi', nomor_induk: '2026001',
      semester: 'Semester Ganjil', tahun_ajaran: '2026/2027', ditandatangani_pada: '2026-11-14T04:00:00.000Z', sha256_hash: 'a'.repeat(64),
    });
    expect(JSON.stringify(r.data)).not.toMatch(/nilai|predikat/i);
  });

  it('bentuk token salah: 400', async () => {
    await expect(buat().periksa('bukan-token')).rejects.toBeInstanceOf(BadRequestException);
    await expect(buat().periksa(`${STO}.zz`)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('HMAC tidak cocok dengan identitas (jenjang atau record ditukar): 404 yang sama dengan id tak dikenal', async () => {
    await expect(buat().periksa(token('SMA'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(buat().periksa(token('SMP', STO))).rejects.toBeInstanceOf(NotFoundException);
    await expect(buat({ storage: null }).periksa(token())).rejects.toBeInstanceOf(NotFoundException);
  });

  it('objek bukan rapor, atau rapor tidak lagi DISETUJUI: 404', async () => {
    await expect(buat({ storage: { jenjang_unit: 'SMP', modul_asal: 'SURAT', id_record_asal: REC, sha256_hash: null } }).periksa(token())).rejects.toBeInstanceOf(NotFoundException);
    await expect(buat({ rapor: null }).periksa(token())).rejects.toBeInstanceOf(NotFoundException);
  });

  it('PDF belum dilampirkan: tetap sah, sha256 null', async () => {
    const r = await buat({ storage: { jenjang_unit: 'SMP', modul_asal: 'RAPOR', id_record_asal: REC, sha256_hash: null } }).periksa(token());
    expect(r.data?.sha256_hash).toBeNull();
  });

  it('PRM-04: token kwitansi sah mengembalikan detail pembayaran, token palsu ditolak 404', async () => {
    const barisKw = {
      no_kwitansi: 'KW/SD/202611/0001', nominal_bayar: '150000', metode_pembayaran: 'TUNAI',
      created_at: new Date('2026-11-23T04:00:00Z'), nama_lengkap: 'Ani Lestari', nis: '2026001',
      jenis_tagihan: 'SPP Bulanan', bulan: '2026-11', semester: 'Semester Ganjil', tahun_ajaran: '2026/2027',
      nama_petugas: 'Kasir SD',
    };
    const tok = buatTokenKwitansi('SD', REC);
    const r = await buat({ rapor: barisKw }).periksa(tok);
    expect(r.data).toMatchObject({
      valid: true, jenis_dokumen: 'Kwitansi Pembayaran', jenjang: 'SD', nama_siswa: 'Ani Lestari',
      no_kwitansi: 'KW/SD/202611/0001', nominal_bayar: 150000, metode_pembayaran: 'TUNAI',
      uraian: 'SPP Bulanan (2026-11)', petugas: 'Kasir SD', sha256_hash: null,
    });
    const tokPalsu = tok.replace('kw-sd-', 'kw-smp-');
    await expect(buat({ rapor: barisKw }).periksa(tokPalsu)).rejects.toBeInstanceOf(NotFoundException);
    await expect(buat({ rapor: null }).periksa(tok)).rejects.toBeInstanceOf(NotFoundException);
  });
});
