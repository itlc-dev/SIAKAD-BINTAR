import { buatXlsx, type SelUji } from '../../../test/xlsx-fixture';
import { petakanDapodik, serialKeIso, uraiKelas } from './dapodik';
import { bacaXlsx, XlsxError } from './xlsx-reader';

/** Meniru tata letak unduhan Dapodik 2026 (judul induk "Data Ayah"/"Data Ibu" bergabung, anak judul di baris berikutnya). Data fiktif. */
const JUDUL: SelUji[] = ['No', 'Nama', 'KELAS', 'NIPD', 'JK', 'NISN', 'Tempat Lahir', 'Tanggal Lahir', 'NIK', 'Agama', 'Alamat', 'Kelurahan',
  'Kecamatan', 'Kode Pos', 'Jenis Tinggal', 'HP', 'Data Ayah', null, null, null, null, null, 'Data Ibu', null, null, null, null, null,
  'No Peserta Ujian Nasional', 'No Seri Ijazah', 'Sekolah Asal', 'Anak ke-berapa'];
const ANAK: SelUji[] = [...Array<SelUji>(16).fill(null), 'Nama', 'Tahun Lahir', 'Jenjang Pendidikan', 'Pekerjaan', 'Penghasilan', 'NIK',
  'Nama', 'Tahun Lahir', 'Jenjang Pendidikan', 'Pekerjaan', 'Penghasilan', 'NIK'];
const siswa = (o: Partial<Record<string, SelUji>> = {}): SelUji[] => [
  o.no ?? '1', o.nama ?? 'SISWA UJI SATU', o.kelas === null ? null : (o.kelas ?? 'KELAS XI TKR 1'), o.nipd ?? '25320001', o.jk ?? 'L', o.nisn ?? '0102136638', 'Medan',
  o.lahir ?? '2010-04-14', 'RAHASIA', 'Islam', 'Jl. Uji No. 1', 'Terjun / Terjun', 'Kec. Medan Deli', '20256', 'Bersama orang tua', o.hp ?? '081200000001',
  'AYAH UJI', '1980', 'SMP / sederajat', 'Petani', '< Rp1.000.000', 'RAHASIA', 'IBU UJI', '1981', 'SMA / sederajat', 'Tidak bekerja', 'Tidak Berpenghasilan',
  'RAHASIA', null, null, 'SMP UJI 1', '3',
];
const berkas = (data: SelUji[][], judul: SelUji[][] = [JUDUL, ANAK]) =>
  bacaXlsx(buatXlsx([['Daftar Peserta Didik'], ['SEKOLAH UJI'], ['Kecamatan Uji'], ['Tanggal Unduh: 2026-11-14'], ...judul, ...data]));

describe('uraiKelas', () => {
  it.each([
    ['KELAS XI TKR 1', true, { tingkat: '11', peminatan: 'TKR', nama_rombel: 'XI TKR 1' }],
    ['KELAS X TRO 3', true, { tingkat: '10', peminatan: 'TRO', nama_rombel: 'X TRO 3' }],
    ['KELAS XII TKR', true, { tingkat: '12', peminatan: 'TKR', nama_rombel: 'XII TKR' }],
    ['  kelas   xii   tsm  2 ', true, { tingkat: '12', peminatan: 'TSM', nama_rombel: 'XII TSM 2' }],
    ['KELAS XI AKL 2', true, { tingkat: '11', peminatan: 'AKL', nama_rombel: 'XI AKL 2' }],
    ['Kelas 7A', false, { tingkat: '7', peminatan: '', nama_rombel: '7A' }],
    ['VII-B', false, { tingkat: '7', peminatan: '', nama_rombel: 'VII-B' }],
    ['KELAS IX C', false, { tingkat: '9', peminatan: '', nama_rombel: 'IX C' }],
    ['KELAS 1 MERAH', false, { tingkat: '1', peminatan: '', nama_rombel: '1 MERAH' }],
    ['KELAS X IPA 1', false, { tingkat: '10', peminatan: '', nama_rombel: 'X IPA 1' }],
    ['KELAS 12', true, { tingkat: '12', peminatan: '', nama_rombel: '12' }],
  ])('%s (smk=%s)', (teks, smk, harapan) => {
    expect(uraiKelas(teks, smk)).toEqual(harapan);
  });

  it.each(['', 'KELAS', 'KELAS TKR 1', 'XITKR', 'KELAS 13 A', 'KELAS 0'])('tingkat tidak terbaca dari %j', (teks) => {
    expect(uraiKelas(teks, true)).toBeNull();
  });
});

describe('serialKeIso', () => {
  it('mengubah tanggal serial Excel', () => {
    expect(serialKeIso(40282)).toBe('2010-04-14');
    expect(serialKeIso(0)).toBeNull();
    expect(serialKeIso(Number.NaN)).toBeNull();
  });
});

describe('petakanDapodik', () => {
  it('memetakan kolom Dapodik ke kunci baku dan memakai nomor baris Excel', () => {
    const { baris, kolom_diabaikan } = petakanDapodik(berkas([siswa(), siswa({ no: '2', nama: 'SISWA UJI DUA', nisn: '3119657606', kelas: 'KELAS X TRO 2' })]), { smk: true });
    expect(baris.map((b) => b.no_baris)).toEqual([7, 8]);
    expect(baris[0]!.data).toEqual({
      nama: 'SISWA UJI SATU', kelas: 'KELAS XI TKR 1', nipd: '25320001', jk: 'L', nisn: '0102136638', tempat_lahir: 'Medan', tanggal_lahir: '2010-04-14',
      agama: 'Islam', alamat: 'Jl. Uji No. 1, Terjun, Kec. Medan Deli, 20256', jenis_tinggal: 'Bersama orang tua', no_hp: '081200000001',
      ayah_nama: 'AYAH UJI', ayah_tahun_lahir: '1980', ayah_jenjang_pendidikan: 'SMP / sederajat', ayah_pekerjaan: 'Petani', ayah_penghasilan: '< Rp1.000.000',
      ibu_nama: 'IBU UJI', ibu_tahun_lahir: '1981', ibu_jenjang_pendidikan: 'SMA / sederajat', ibu_pekerjaan: 'Tidak bekerja', ibu_penghasilan: 'Tidak Berpenghasilan',
      sekolah_asal: 'SMP UJI 1', anak_ke: '3', tingkat: '11', peminatan: 'TKR', nama_rombel: 'XI TKR 1',
    });
    expect(baris[1]!.data).toMatchObject({ tingkat: '10', peminatan: 'TRO', nama_rombel: 'X TRO 2' });
    // NIK siswa dan orang tua tidak pernah masuk ke staging, hanya dilaporkan sebagai kolom yang diabaikan.
    expect(JSON.stringify(baris)).not.toContain('RAHASIA');
    expect(kolom_diabaikan).toEqual(expect.arrayContaining(['nik', 'ayah_nik', 'ibu_nik', 'no_peserta_ujian_nasional', 'no_seri_ijazah']));
  });

  it('unit non-SMK tidak mengambil peminatan dari nama kelas', () => {
    const { baris } = petakanDapodik(berkas([siswa({ kelas: 'KELAS X IPA 1' })]), { smk: false });
    expect(baris[0]!.data.tingkat).toBe('10');
    expect(baris[0]!.data.peminatan).toBeUndefined();
  });

  it('memulihkan nol di depan NISN yang hilang pada sel angka, tetapi tidak menyentuh teks', () => {
    const angka = siswa({ nisn: 102136638 }); // Excel menyimpan 0102136638 sebagai angka 102136638
    expect(petakanDapodik(berkas([angka]), { smk: true }).baris[0]!.data.nisn).toBe('0102136638');
    expect(petakanDapodik(berkas([siswa({ nisn: '102136638' })]), { smk: true }).baris[0]!.data.nisn).toBe('102136638');
  });

  it('mengubah tanggal lahir serial Excel dan menyeragamkan jenis kelamin', () => {
    const { baris } = petakanDapodik(berkas([siswa({ lahir: 40282, jk: 'Perempuan' })]), { smk: true });
    expect(baris[0]!.data).toMatchObject({ tanggal_lahir: '2010-04-14', jk: 'P' });
  });

  it('membuang HP placeholder ("0", "-") dan melewati baris kosong atau catatan kaki', () => {
    const { baris } = petakanDapodik(berkas([siswa({ hp: '0' }), [], ['Dicetak oleh operator']]), { smk: true });
    expect(baris).toHaveLength(1);
    expect(baris[0]!.data.no_hp).toBeUndefined();
  });

  it('kelas kosong -> tidak ada tingkat (siswa diimpor tanpa penempatan)', () => {
    const { baris } = petakanDapodik(berkas([siswa({ kelas: null })]), { smk: true });
    expect(baris[0]!.data.kelas).toBeUndefined();
    expect(baris[0]!.data.tingkat).toBeUndefined();
  });

  it('kelas yang tidak terbaca tetap membawa teks aslinya (galat dilaporkan validasi SQL)', () => {
    const { baris } = petakanDapodik(berkas([siswa({ kelas: 'KELAS KHUSUS' })]), { smk: true });
    expect(baris[0]!.data).toMatchObject({ kelas: 'KELAS KHUSUS' });
    expect(baris[0]!.data.tingkat).toBeUndefined();
  });

  it('format datar tanpa judul induk ("Nama Ayah", "Pekerjaan Ibu") juga dikenali', () => {
    const rows = bacaXlsx(buatXlsx([
      ['Nama', 'NISN', 'JK', 'Tanggal Lahir', 'Nama Ayah', 'Pekerjaan Ayah', 'Nama Ibu', 'Penghasilan Ibu'],
      ['SISWA UJI', '0102136638', 'L', '2010-04-14', 'AYAH UJI', 'Petani', 'IBU UJI', '< Rp1.000.000'],
    ]));
    expect(petakanDapodik(rows, { smk: false }).baris[0]!.data).toMatchObject({
      ayah_nama: 'AYAH UJI', ayah_pekerjaan: 'Petani', ibu_nama: 'IBU UJI', ibu_penghasilan: '< Rp1.000.000',
    });
  });

  it('menolak berkas tanpa baris judul Dapodik', () => {
    const rows = bacaXlsx(buatXlsx([['Kolom A', 'Kolom B'], ['1', '2']]));
    expect(() => petakanDapodik(rows, { smk: true })).toThrow(XlsxError);
    expect(() => petakanDapodik(rows, { smk: true })).toThrow(/Baris judul Dapodik tidak ditemukan/);
  });

  it('menolak berkas yang kolom wajibnya tidak lengkap', () => {
    const rows = bacaXlsx(buatXlsx([['Nama', 'NISN'], ['SISWA UJI', '0102136638']]));
    expect(() => petakanDapodik(rows, { smk: true })).toThrow(/Kolom wajib tidak ada di berkas: jk, tanggal_lahir/);
  });

  it('menolak berkas yang hanya berisi judul', () => {
    expect(() => petakanDapodik(berkas([]), { smk: true })).toThrow(/tidak ada baris peserta didik/);
  });
});
