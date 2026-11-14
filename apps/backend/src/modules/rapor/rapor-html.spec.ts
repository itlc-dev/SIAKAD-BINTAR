import { bangunHtmlRapor, esc, type DataRaporPdf } from './rapor-html';

const dasar = (): DataRaporPdf => ({
  sekolah: 'SMP Contoh',
  jenjang: 'SMP',
  siswa: { nama_lengkap: 'Ani Budi', nisn: '0012345678', nis: '2026001', kelas: '7-A', semester: 'Ganjil', tahun_ajaran: '2026/2027' },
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
    expect(h).toContain('91,23');
    expect(h).toContain('Ananda Ani menguasai A.<br>Perlu bimbingan B.');
    expect(h).toContain('1 hari');
    expect(h).toContain('src="data:image/png;base64,AAA"');
    expect(h).toContain('https://x/api/v1/verifikasi/id.h');
    expect(h).not.toContain('D. Keputusan'); // semester ganjil: tanpa keputusan
  });

  it('menampilkan keputusan bila ada, dan "-" untuk nilai kosong', () => {
    const d = dasar();
    d.catatan.keputusan = 'NAIK';
    d.mapel.push({ nama: 'IPA', nilai: null, predikat: null, deskripsi: null });
    const h = bangunHtmlRapor(d);
    expect(h).toContain('<h2>D. Keputusan</h2>');
    expect(h).toMatch(/<td>IPA<\/td><td class="c">-<\/td><td class="c">-<\/td><td>-<\/td>/);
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
});
