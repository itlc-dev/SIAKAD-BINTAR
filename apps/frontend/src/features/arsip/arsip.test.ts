import type { ArsipDokumen } from '@siakad/shared-types';
import { describe, expect, it } from 'vitest';
import {
  buatFormDataArsip,
  dariArsipKeForm,
  formatUkuranBerkas,
  keBodyUpdateArsip,
  MAKS_BYTE_ARSIP,
  namaUnduhArsip,
  periksaBerkasArsip,
  tahunFilterValid,
  tipePratinjauBerkas,
  urutkanArsip,
  urutKeQueryServer,
  validasiFormArsip,
} from './arsip';

const contohArsip = (o: Partial<ArsipDokumen> = {}): ArsipDokumen => ({
  id: 'a-1',
  judul: 'SK Kepala Sekolah',
  kategori: 'SK',
  nomor_dokumen: '001/SK/2026',
  deskripsi: 'Penetapan panitia ujian',
  tahun: '2026',
  id_storage_object: '11111111-1111-4111-8111-111111111111',
  id_uploader: 'u-1',
  created_at: '2026-11-10T08:00:00.000Z',
  updated_at: '2026-11-10T08:00:00.000Z',
  ...o,
});

describe('periksaBerkasArsip', () => {
  it('menerima PDF, JPEG, PNG sampai batas 10 MB', () => {
    expect(periksaBerkasArsip({ type: 'application/pdf', size: 1024 })).toBeNull();
    expect(periksaBerkasArsip({ type: 'image/jpeg', size: MAKS_BYTE_ARSIP })).toBeNull();
    expect(periksaBerkasArsip({ type: 'image/png', size: 500 })).toBeNull();
  });

  it('menolak tipe lain, berkas kosong, dan berkas melebihi 10 MB', () => {
    expect(periksaBerkasArsip({ type: 'text/plain', size: 10 })).toContain('PDF');
    expect(periksaBerkasArsip({ type: 'application/pdf', size: 0 })).toContain('kosong');
    expect(periksaBerkasArsip({ type: 'application/pdf', size: MAKS_BYTE_ARSIP + 1 })).toContain('10 MB');
  });
});

describe('validasiFormArsip', () => {
  const berkasOk = { type: 'application/pdf', size: 2048 };

  it('mewajibkan judul, kategori, dan berkas saat tambah', () => {
    const galat = validasiFormArsip(
      { judul: '   ', kategori: '', nomor_dokumen: '', tahun: '', deskripsi: '' },
      'tambah',
      null,
    );
    expect(galat.map((g) => g.field)).toEqual(['judul', 'kategori', 'file']);
  });

  it('memvalidasi tahun 4 digit dan batas karakter/byte saat tambah vs ubah', () => {
    const galatTambah = validasiFormArsip(
      { judul: 'SK', kategori: 'SK', nomor_dokumen: '', tahun: '26', deskripsi: '😀'.repeat(251) },
      'tambah',
      berkasOk,
    );
    expect(galatTambah.map((g) => g.field)).toEqual(['tahun', 'deskripsi']);

    // 250 karakter emoji = 1000 byte (lolos), 251 byte emoji = 1004 byte di mode tambah; 260 karakter biasa di mode ubah lolos (maks 2000).
    const galatEmoji = validasiFormArsip(
      { judul: 'SK', kategori: 'SK', nomor_dokumen: '', tahun: '2026', deskripsi: '😀'.repeat(251) },
      'tambah',
      berkasOk,
    );
    expect(galatEmoji.some((g) => g.field === 'deskripsi')).toBe(true);

    const galatUbah = validasiFormArsip(
      { judul: 'SK', kategori: 'SK', nomor_dokumen: '', tahun: '2026', deskripsi: 'a'.repeat(300) },
      'ubah',
      null,
    );
    expect(galatUbah).toEqual([]);
  });
});

describe('buatFormDataArsip & keBodyUpdateArsip', () => {
  it('meletakkan semua field teks SEBELUM file dan mengabaikan field opsional kosong', () => {
    const file = new File(['%PDF-1.4'], 'sk.pdf', { type: 'application/pdf' });
    const form = buatFormDataArsip(
      { judul: '  SK Panitia  ', kategori: '  SK  ', nomor_dokumen: '   ', tahun: '2026', deskripsi: '' },
      file,
    );
    const kunci = [...form.keys()];
    expect(kunci).toEqual(['judul', 'kategori', 'tahun', 'file']);
    expect(form.get('judul')).toBe('SK Panitia');
    expect(form.get('kategori')).toBe('SK');
    expect(form.get('tahun')).toBe('2026');
    expect(form.get('file')).toBe(file);
  });

  it('mengirim null untuk field opsional kosong saat PATCH', () => {
    expect(
      keBodyUpdateArsip({ judul: '  SK Baru ', kategori: ' SK ', nomor_dokumen: '  ', tahun: '', deskripsi: ' Catatan ' }),
    ).toEqual({
      judul: 'SK Baru',
      kategori: 'SK',
      nomor_dokumen: null,
      tahun: null,
      deskripsi: 'Catatan',
    });
  });

  it('memetakan ArsipDokumen ke nilai form dengan benar', () => {
    expect(dariArsipKeForm(contohArsip({ nomor_dokumen: null, tahun: null, deskripsi: null }))).toEqual({
      judul: 'SK Kepala Sekolah',
      kategori: 'SK',
      nomor_dokumen: '',
      tahun: '',
      deskripsi: '',
    });
  });
});

describe('urutkanArsip', () => {
  const daftar: ArsipDokumen[] = [
    contohArsip({ id: 'a-1', judul: 'Berita Acara', kategori: 'Kurikulum', tahun: '2024', created_at: '2026-11-01T08:00:00.000Z' }),
    contohArsip({ id: 'a-2', judul: 'Akreditasi 2026', kategori: 'Akreditasi', tahun: '2026', created_at: '2026-11-05T08:00:00.000Z' }),
    contohArsip({ id: 'a-3', judul: 'Catatan Rapat', kategori: 'SK', tahun: null, created_at: '2026-11-03T08:00:00.000Z' }),
  ];

  it('mengurutkan terbaru, terlama, judul, kategori, dan tahun (tahun kosong selalu di akhir)', () => {
    expect(urutkanArsip(daftar, 'terbaru').map((x) => x.id)).toEqual(['a-2', 'a-3', 'a-1']);
    expect(urutkanArsip(daftar, 'terlama').map((x) => x.id)).toEqual(['a-1', 'a-3', 'a-2']);
    expect(urutkanArsip(daftar, 'judul_asc').map((x) => x.id)).toEqual(['a-2', 'a-1', 'a-3']);
    expect(urutkanArsip(daftar, 'judul_desc').map((x) => x.id)).toEqual(['a-3', 'a-1', 'a-2']);
    expect(urutkanArsip(daftar, 'tahun_desc').map((x) => x.id)).toEqual(['a-2', 'a-1', 'a-3']);
    expect(urutkanArsip(daftar, 'tahun_asc').map((x) => x.id)).toEqual(['a-1', 'a-2', 'a-3']);
    expect(urutkanArsip(daftar, 'kategori_asc').map((x) => x.id)).toEqual(['a-2', 'a-1', 'a-3']);
    // Array asal tidak termutasi.
    expect(daftar.map((x) => x.id)).toEqual(['a-1', 'a-2', 'a-3']);
  });
});

describe('tahunFilterValid & formatUkuranBerkas', () => {
  it('menerima kosong atau 4 digit saja', () => {
    expect(tahunFilterValid('')).toBe(true);
    expect(tahunFilterValid('2026')).toBe(true);
    expect(tahunFilterValid('26')).toBe(false);
    expect(tahunFilterValid('abcd')).toBe(false);
  });

  it('memformat ukuran dalam B, KB, dan MB', () => {
    expect(formatUkuranBerkas(512)).toBe('512 B');
    expect(formatUkuranBerkas(2048)).toBe('2,0 KB');
    expect(formatUkuranBerkas(5 * 1024 * 1024)).toBe('5,00 MB');
  });
});

describe('urutKeQueryServer, tipePratinjauBerkas, & namaUnduhArsip', () => {
  it('memetakan opsi urut UI ke sort_by dan sort_order server', () => {
    expect(urutKeQueryServer('terbaru')).toEqual({ sort_by: 'created_at', sort_order: 'desc' });
    expect(urutKeQueryServer('judul_asc')).toEqual({ sort_by: 'judul', sort_order: 'asc' });
    expect(urutKeQueryServer('tahun_desc')).toEqual({ sort_by: 'tahun', sort_order: 'desc' });
    expect(urutKeQueryServer('nomor_asc')).toEqual({ sort_by: 'nomor_dokumen', sort_order: 'asc' });
  });

  it('mengenali tipe pratinjau gambar, pdf, dan fallback', () => {
    expect(tipePratinjauBerkas('application/pdf')).toBe('pdf');
    expect(tipePratinjauBerkas('image/jpeg')).toBe('gambar');
    expect(tipePratinjauBerkas('image/png')).toBe('gambar');
    expect(tipePratinjauBerkas(null)).toBe('lainnya');
  });

  it('menghasilkan nama unduh dari nama_berkas server atau fallback judul + ekstensi', () => {
    expect(namaUnduhArsip({ nama_berkas: 'sk-2026.pdf', judul: 'SK', mime_type: 'application/pdf' })).toBe('sk-2026.pdf');
    expect(namaUnduhArsip({ nama_berkas: null, judul: 'Foto/Scan: SK', mime_type: 'image/jpeg' })).toBe('Foto-Scan- SK.jpg');
  });
});
