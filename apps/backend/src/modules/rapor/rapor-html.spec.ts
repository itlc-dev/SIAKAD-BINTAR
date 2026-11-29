import { bangunHtmlRapor, esc, teksKeputusan, type DataRaporPdf } from './rapor-html';

describe('teksKeputusan', () => {
  it('menulis kalimat keputusan sesuai tingkat kelas', () => {
    expect(teksKeputusan('NAIK', 'SMP', 7)).toBe('Naik ke kelas 8');
    expect(teksKeputusan('TINGGAL', 'SMP', 7)).toBe('Tinggal di kelas 7');
  });
  it('NAIK di tingkat akhir jenjang ditulis Lulus, sama dengan aturan database', () => {
    expect(teksKeputusan('NAIK', 'SD', 6)).toBe('Lulus');
    expect(teksKeputusan('NAIK', 'MTS', 9)).toBe('Lulus');
    expect(teksKeputusan('NAIK', 'SMK', 12)).toBe('Lulus');
    expect(teksKeputusan('LULUS', 'SMA', 12)).toBe('Lulus');
  });
  it('TINGGAL di tingkat akhir tetap Tinggal', () => {
    expect(teksKeputusan('TINGGAL', 'SD', 6)).toBe('Tinggal di kelas 6');
  });
  it('tanpa tingkat memakai kalimat umum', () => {
    expect(teksKeputusan('NAIK', 'SMP', null)).toBe('Naik kelas');
    expect(teksKeputusan('TINGGAL', 'SMP')).toBe('Tinggal kelas');
  });
});

const dasar = (): DataRaporPdf => ({
  sekolah: 'SMP Contoh',
  jenjang: 'SMP',
  alamat: 'Jl. Contoh No. 1',
  siswa: { nama_lengkap: 'Ani Budi', nisn: '0012345678', nis: '2026001', kelas: '7-A', fase: 'D', semester: 'Ganjil', tahun_ajaran: '2026/2027' },
  mapel: [{ nama: 'Matematika', nilai: 91.23, predikat: 'A', deskripsi: 'Ananda Ani menguasai A.\nPerlu bimbingan B.' }],
  catatan: { catatan_wali_kelas: 'Rajin', sakit: 1, izin: 2, alpha: 0, keputusan: null, wali_kelas: 'Bu Guru' },
  ttd: { penyetuju: 'Pak Kepsek', tanggal: '14 November 2026', qr_data_url: 'data:image/png;base64,AAA', tautan: 'https://x/api/v1/verifikasi/id.h' },
});

describe('rapor-html', () => {
  it('esc mengganti lima karakter markup dan menangani null', () => {
    expect(esc(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
    expect(esc(null)).toBe('');
    expect(esc(7)).toBe('7');
  });

  it('memuat identitas, nilai dengan koma desimal, kehadiran, QR, dan tautan', () => {
    const h = bangunHtmlRapor(dasar());
    expect(h).toContain('Ani Budi');
    expect(h).toContain('>91<'); // nilai akhir ditampilkan bulat
    expect(h).toContain('Ananda Ani menguasai A.</td></tr><tr><td>Perlu bimbingan B.');
    expect(h).toContain('<tr><td>Sakit</td><td>1 hari</td></tr>');
    expect(h).toContain('<tr><td>Izin</td><td>2 hari</td></tr>');
    expect(h).toContain('<tr><td>Tanpa Keterangan</td><td>0 hari</td></tr>');
    expect(h).toContain('Orang Tua/Wali');
    expect(h).toContain('Medan, 14 November 2026');
    expect(h).toContain('src="data:image/png;base64,AAA"');
    expect(h).toContain('https://x/api/v1/verifikasi/id.h');
    expect(h).not.toContain('E. Keputusan'); // semester ganjil: tanpa keputusan
  });

  it('menampilkan keputusan bila ada, dan "-" untuk nilai kosong', () => {
    const d = dasar();
    d.catatan.keputusan = 'NAIK';
    d.mapel.push({ nama: 'IPA', nilai: null, predikat: null, deskripsi: null });
    const h = bangunHtmlRapor(d);
    expect(h).toContain('<h2>E. Keputusan</h2>');
    expect(h).toMatch(/>IPA<\/td><td class="c mid" rowspan="2">-<\/td><td>-<\/td><\/tr><tr><td>-<\/td>/);
  });

  it('tidak membiarkan markup dari data masuk ke HTML', () => {
    const d = dasar();
    d.siswa.nama_lengkap = '<script>alert(1)</script>';
    d.catatan.catatan_wali_kelas = '<img src=x onerror=alert(1)>';
    d.mapel[0]!.nama = '"><b>x</b>';
    const h = bangunHtmlRapor(d);
    expect(h).not.toContain('<script>');
    expect(h).not.toContain('<img src=x');
    expect(h).not.toContain('<b>x</b>');
    expect(h).toContain('&lt;script&gt;');
  });

  it('rapor tanpa nilai tetap membentuk tabel yang sah', () => {
    const d = dasar();
    d.mapel = [];
    expect(bangunHtmlRapor(d)).toContain('Belum ada nilai');
  });

  it('kepala identitas: NIS/NISN, sekolah, alamat, fase, dan tahun pelajaran', () => {
    const h = bangunHtmlRapor(dasar());
    expect(h).toContain('2026001/0012345678');
    expect(h).toContain('Jl. Contoh No. 1');
    expect(h).toContain(': D</td>');
    expect(h).toContain('Tahun Pelajaran');
    expect(h).toContain('ANI BUDI');
  });

  it('capaian dipecah dua baris dan mapel diberi pita kelompok A/B bernomor berlanjut', () => {
    const d = dasar();
    d.mapel = [
      { nama: 'Bahasa Arab', nilai: 83, predikat: 'B', deskripsi: 'Menunjukkan X.\nPerlu bantuan Y.', kelompok: 'MULOK' },
      { nama: 'Matematika', nilai: 84, predikat: 'B', deskripsi: 'Menunjukkan A.\nPerlu bantuan B.', kelompok: 'UMUM' },
    ];
    const h = bangunHtmlRapor(d);
    expect(h.indexOf('Mata Pelajaran Umum')).toBeLessThan(h.indexOf('Matematika'));
    expect(h.indexOf('Matematika')).toBeLessThan(h.indexOf('Muatan Lokal'));
    expect(h).toContain('<td class="c">B</td><td colspan="3">Muatan Lokal');
    expect(h).toContain('<td class="c" rowspan="2">2</td><td rowspan="2" class="mid">Bahasa Arab');
    expect(h).toContain('<td>Menunjukkan A.</td></tr><tr><td>Perlu bantuan B.</td>');
  });

  it('sub-mapel dikelompokkan di bawah baris induk dan dinomori 5.1, 5.2', () => {
    const d = dasar();
    d.mapel = [
      { nama: 'Matematika', nilai: 80, predikat: null, deskripsi: null },
      { nama: 'Fisika', nilai: 83, predikat: null, deskripsi: null, induk: 'Ilmu Pengetahuan Alam' },
      { nama: 'Kimia', nilai: 84, predikat: null, deskripsi: null, induk: 'Ilmu Pengetahuan Alam' },
    ];
    const h = bangunHtmlRapor(d);
    expect(h.match(/Ilmu Pengetahuan Alam/g)).toHaveLength(1);
    expect(h).toContain('<td class="c">2</td><td colspan="3" class="induk">Ilmu Pengetahuan Alam');
    expect(h).toContain('<span class="sub">2.1</span>Fisika');
    expect(h).toContain('<span class="sub">2.2</span>Kimia');
  });

  it('ekstrakurikuler: isi dari data, minimal dua baris', () => {
    const d = dasar();
    d.ekstra = [{ nama: 'Pramuka', predikat: 'B', keterangan: 'Aktif mengikuti kegiatan' }];
    const h = bangunHtmlRapor(d);
    expect(h).toContain('B. Ekstrakurikuler');
    expect(h).toContain('<td>Pramuka</td><td class="c">B</td><td>Aktif mengikuti kegiatan</td>');
    expect(h).toContain('<td class="c">2</td><td>&nbsp;</td>');
  });

  it('kaki halaman memuat wali kelas, kelas, kurikulum, tahun ajaran, dan nomor halaman; teks di-escape untuk CSS', () => {
    const d = dasar();
    d.kurikulum = 'Merdeka';
    d.catatan.wali_kelas = 'Bu "Guru" </style><b>';
    const h = bangunHtmlRapor(d);
    expect(h).toContain('| Rapor Kurikulum Merdeka TP. 2026/2027');
    expect(h).toContain('counter(page) " of " counter(pages)');
    expect(h).not.toContain('</style><b>');
    expect(h).not.toMatch(/content: "[^"]*"[^;]*Guru"/);
  });

  it('watermark logo ditaruh di lapisan paling belakang hanya bila datanya ada', () => {
    const d = dasar();
    expect(bangunHtmlRapor(d)).not.toContain('class="watermark"');
    d.watermark_data_url = 'data:image/png;base64,BBB';
    const h = bangunHtmlRapor(d);
    expect(h).toContain('<div class="watermark"><img alt="" src="data:image/png;base64,BBB"></div>');
    expect(h).toContain('z-index: -1');
  });

  it('format Kurikulum 2013 menampilkan A. Sikap, B. Pengetahuan, C. Keterampilan dengan KKM & predikat, dan meng-escape HTML', () => {
    const d = dasar();
    d.jenjang = 'SMA';
    d.kurikulum = '2013';
    d.siswa.kelas = '11-A';
    d.sikap_k13 = {
      predikat_spiritual: 'SB',
      deskripsi_spiritual: 'Taat beribadah <b>aman</b>.',
      predikat_sosial: 'B',
      deskripsi_sosial: 'Disiplin dan bertanggung jawab.',
    };
    d.mapel = [
      {
        nama: 'Matematika',
        nilai: 84.13,
        predikat: 'B',
        deskripsi: null,
        kelompok: 'UMUM',
        kkm: 75,
        nilai_pengetahuan: 83.5,
        predikat_pengetahuan: 'B',
        deskripsi_pengetahuan: 'Menguasai konsep fungsi dengan baik.',
        nilai_keterampilan: 84.75,
        predikat_keterampilan: 'B',
        deskripsi_keterampilan: 'Terampil menyelesaikan soal terapan.',
      },
    ];
    d.catatan.keputusan = 'NAIK';
    const h = bangunHtmlRapor(d);
    expect(h).toContain('Kurikulum 2013');
    expect(h).toContain('A. Sikap');
    expect(h).toContain('1. Sikap Spiritual');
    expect(h).toContain('Sangat Baik (SB)');
    expect(h).toContain('Taat beribadah &lt;b&gt;aman&lt;/b&gt;.');
    expect(h).not.toContain('<b>aman</b>');
    expect(h).toContain('2. Sikap Sosial');
    expect(h).toContain('B. Pengetahuan');
    expect(h).toContain('C. Keterampilan');
    expect(h).toContain('>75<');
    expect(h).toContain('>84<');
    expect(h).toContain('>85<');
    expect(h).toContain('Menguasai konsep fungsi dengan baik.');
    expect(h).toContain('Terampil menyelesaikan soal terapan.');
    expect(h).toContain('D. Ekstrakurikuler');
    expect(h).toContain('E. Ketidakhadiran');
    expect(h).toContain('F. Catatan Wali Kelas');
    expect(h).toContain('G. Keputusan');
  });
});
