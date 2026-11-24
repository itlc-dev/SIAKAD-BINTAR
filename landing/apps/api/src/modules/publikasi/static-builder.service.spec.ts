import type { PengaturanSekolah, ProgramJenjang } from '@bintar-cms/types';
import { LANDING_CSS, LANDING_JS, TOKENS_CSS } from './static-assets';
import { escapeHtml, renderStaticSite, safeUrl } from './static-builder.service';

const BASE_PENGATURAN: PengaturanSekolah = {
  id: 1,
  nama_yayasan: 'YAYASAN PENDIDIKAN BINA TARUNA JAYA',
  subjudul_yayasan: 'MEDAN',
  nama_singkat: 'Bina Taruna',
  tagline: 'Dari SD sampai SMK',
  logo_url: 'assets/logo-bintar.png',
  hero_judul: 'Sekolah dari SD hingga SMK.',
  hero_subjudul: 'Subjudul <script>alert(1)</script>',
  hero_foto_url: 'assets/foto-gerbang.jpeg',
  tentang_judul: 'Tentang Bina Taruna Jaya',
  tentang_foto_url: 'assets/foto-sekolah.jpeg',
  tentang_paragraf: ['Paragraf pertama.'],
  visi: 'Visi sekolah.',
  misi: ['Misi satu.'],
  sejarah: [{ tahun: '2026', judul: 'SIAKAD', deskripsi: 'Dipakai.' }],
  sejarah_foto_url: 'assets/foto-sekolah.jpeg',
  faq: [{ pertanyaan: 'Tanya?', jawaban: 'Jawab.' }],
  email: 'contoh@sekolah.sch.id',
  nomor_admin: '0812-0000-0000',
  alamat: 'Jl. Contoh',
  jam_layanan: '07.30 - 15.00',
  peta_embed_url: 'https://maps.app.goo.gl/e5EGvTbeK5DwYzcR6',
  tampil_ppdb: true,
  ppdb_teks_bilah: 'PPDB dibuka.',
  ppdb_judul_cta: 'Daftar sekarang',
  ppdb_deskripsi_cta: 'Deskripsi CTA.',
  url_ppdb: 'https://ppdb.contoh.sch.id',
  url_lacak_ppdb: 'https://ppdb.contoh.sch.id/lacak',
  url_siakad: 'https://siakad.contoh.sch.id',
  perlu_publikasi: false,
  updated_at: '2026-11-24T00:00:00.000Z',
};

const PROGRAMS: ProgramJenjang[] = (
  [
    ['sd', 'SD', 'SD', 'Sekolah Dasar'],
    ['smp', 'SMP', 'SMP', 'Sekolah Menengah Pertama'],
    ['mts', 'MTs', 'MTS', 'Madrasah Tsanawiyah'],
    ['sma', 'SMA', 'SMA', 'Sekolah Menengah Atas'],
    ['smk-tr', 'SMK-TR', 'SMKTR', 'Sekolah Menengah Kejuruan'],
    ['smk-bm', 'SMK-BM', 'SMKBM', 'Sekolah Menengah Kejuruan'],
  ] as const
).map(([slug, kode, tema, nama], idx) => ({
  id: `id-${slug}`,
  slug,
  kode,
  tema_jenjang: tema,
  nama,
  judul: `${nama} Bina Taruna`,
  ringkas: `Ringkas ${kode}`,
  tujuan: `Tujuan ${kode}`,
  butir_tujuan: ['Butir 1'],
  peminatan: slug === 'sma' ? [{ nama: 'IPA', keterangan: 'Sains' }] : [],
  galeri: [],
  brosur_url: slug === 'sd' ? '/uploads/brosur-sd.pdf' : null,
  brosur_nama: slug === 'sd' ? 'Brosur-SD.pdf' : null,
  brosur_ukuran: slug === 'sd' ? '2 MB' : null,
  brosur_preview_url: null,
  operator_nama: `Operator ${kode}`,
  operator_wa: '0812-0000-0001',
  operator_email: `${slug}@sekolah.sch.id`,
  urutan: idx + 1,
  updated_at: '2026-11-24T00:00:00.000Z',
}));

describe('StaticBuilderService (renderStaticSite)', () => {
  it('menghindari hex literal di landing.css sesuai aturan desain', () => {
    const hexMatches = LANDING_CSS.match(/#[0-9a-fA-F]{3,8}\b/g);
    expect(hexMatches).toBeNull();
  });

  it('melakukan escapeHtml dan memblokir URL berbahaya javascript:', () => {
    expect(escapeHtml('<script>x</script>')).toBe('&lt;script&gt;x&lt;/script&gt;');
    expect(safeUrl('javascript:alert(1)')).toBe('#');
    expect(safeUrl('data:text/html,xss')).toBe('#');
    expect(safeUrl('https://siakad.contoh.sch.id')).toBe('https://siakad.contoh.sch.id');
    expect(safeUrl('assets/logo.png', '../')).toBe('../assets/logo.png');
  });

  it('merender seluruh halaman statis, menyematkan pengumuman, dan mendukung sembunyi bilah PPDB', () => {
    const pages = renderStaticSite({
      pengaturan: BASE_PENGATURAN,
      programs: PROGRAMS,
      posTerbit: [
        {
          id: 'pos-1',
          slug: 'pengumuman-ppdb',
          tipe: 'PENGUMUMAN',
          judul: 'PPDB 2027',
          ringkasan: 'Ringkas',
          isi: 'Paragraf 1\n\nParagraf 2',
          penulis: 'Admin',
          waktu_baca: null,
          sampul_url: null,
          disematkan: true,
          berlaku_sampai: '2027-01-30',
          status: 'TERBIT',
          published_at: '2026-11-24T00:00:00.000Z',
          id_penulis_user: null,
          created_at: '2026-11-24T00:00:00.000Z',
          updated_at: '2026-11-24T00:00:00.000Z',
        },
      ],
      prestasiTerbit: [],
      fasilitasAktif: [],
    });

    const paths = pages.map((p) => p.path);
    expect(paths).toContain('index.html');
    expect(paths).toContain('program/sd.html');
    expect(paths).toContain('program/smk-tr.html');
    expect(paths).toContain('program/smk-bm.html');
    expect(paths).toContain('fasilitas.html');
    expect(paths).toContain('tentang.html');
    expect(paths).toContain('kontak.html');
    expect(paths).toContain('pos/index.html');
    expect(paths).toContain('pos/pengumuman-ppdb.html');
    expect(paths).toContain('prestasi.html');

    const indexHtml = pages.find((p) => p.path === 'index.html')!.content;
    expect(indexHtml).not.toContain('<script>alert(1)</script>');
    expect(indexHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(indexHtml).toContain('Disematkan');
    expect(indexHtml).toContain('<span class="sorot">SD</span>');
    expect(indexHtml).toContain('<span class="sorot">SMK</span>');
    expect(indexHtml).toContain('class="bt-btn bt-btn--cta"');
    // Dropdown Program (desktop & mobile) hanya menampilkan singkatan (tanpa kepanjangan <span>)
    const ddMatch = indexHtml.match(/id="nav-prog-menu"[^>]*>([\s\S]*?)<\/div>/);
    expect(ddMatch?.[1]).toContain('<li><a href="program/sd.html"><b>SD</b></a></li>');
    expect(ddMatch?.[1]).not.toContain('Sekolah Dasar');
    const mobSubMatch = indexHtml.match(/id="mob-prog-sub"[^>]*>([\s\S]*?)<\/ul>/);
    expect(mobSubMatch?.[1]).toContain('<li><a href="program/sd.html"><b>SD</b></a></li>');
    expect(mobSubMatch?.[1]).not.toContain('Sekolah Dasar');

    // Token warna, font Neo-Grotesque (Inter), & animasi sesuai revisi landing page
    expect(TOKENS_CSS).toContain('--hijau-600: #144d2f;');
    expect(TOKENS_CSS).toContain('--warna-sorot: #f5cd28;');
    expect(TOKENS_CSS).toContain("--font-sans: 'Inter', 'Helvetica Neue', 'Helvetica', 'Arial', sans-serif;");
    expect(TOKENS_CSS).toContain('linear-gradient(');
    expect(indexHtml).toContain('fonts.googleapis.com/css2?family=Inter');
    expect(LANDING_CSS).toContain('[hidden] { display: none !important; }');
    expect(LANDING_CSS).toContain('.kosong[hidden] { display: none; }');
    expect(LANDING_CSS).toContain('@keyframes hero-zoom');
    expect(LANDING_CSS).toContain('.rv-pita');
    expect(LANDING_CSS).not.toContain('.pita li:first-child a { padding-left: 0; }');
    expect(LANDING_JS).toContain('IntersectionObserver');

    // Fasilitas digabung tanpa filter per jenjang
    const fasilitasHtml = pages.find((p) => p.path === 'fasilitas.html')!.content;
    expect(fasilitasHtml).not.toContain('data-filter-group="fasilitas"');

    // Lokasi Google Maps pada Kontak
    const kontakHtml = pages.find((p) => p.path === 'kontak.html')!.content;
    expect(kontakHtml).toContain('output=embed');
    expect(kontakHtml).toContain('3.7029396,98.6587225');
    expect(kontakHtml).toContain('https://maps.app.goo.gl/e5EGvTbeK5DwYzcR6');
    expect(kontakHtml).toContain('Buka di Google Maps');

    const smpHtml = pages.find((p) => p.path === 'program/smp.html')!.content;
    expect(smpHtml).toContain('data-jenjang="SMP"');
    expect(smpHtml).toContain('Brosur belum tersedia');
    expect(smpHtml).toContain('../assets/logo-program-smp.png');
    expect(smpHtml).toContain('../assets/program-hero-smp.jpg');

    const sdHtml = pages.find((p) => p.path === 'program/sd.html')!.content;
    expect(sdHtml).toContain('../assets/logo-program-sd.png');
    expect(sdHtml).toContain('../assets/program-hero-sd.jpg');

    const mtsHtml = pages.find((p) => p.path === 'program/mts.html')!.content;
    expect(mtsHtml).toContain('../assets/logo-program-mts.png');
    expect(mtsHtml).toContain('../assets/program-hero-mts.jpg');

    const smaHtml = pages.find((p) => p.path === 'program/sma.html')!.content;
    expect(smaHtml).toContain('../assets/logo-program-sma.png');
    expect(smaHtml).toContain('class="ph__dekor"');

    const smkTrHtml = pages.find((p) => p.path === 'program/smk-tr.html')!.content;
    const smkBmHtml = pages.find((p) => p.path === 'program/smk-bm.html')!.content;
    expect(smkTrHtml).toContain('../assets/logo-program-smk.png');
    expect(smkBmHtml).toContain('../assets/logo-program-smk.png');

    const tanpaPpdb = renderStaticSite({
      pengaturan: {
        ...BASE_PENGATURAN,
        tampil_ppdb: false,
        email: '',
        nomor_admin: '',
        alamat: '',
        jam_layanan: '',
        faq: [],
        sejarah: [],
      },
      programs: PROGRAMS.map((p) => ({
        ...p,
        operator_nama: '',
        operator_wa: '',
        operator_email: '',
      })),
      posTerbit: [],
      prestasiTerbit: [],
      fasilitasAktif: [],
    });
    const indexTanpaPpdb = tanpaPpdb.find((p) => p.path === 'index.html')!.content;
    expect(indexTanpaPpdb).not.toContain('id="bar-ppdb"');
    expect(indexTanpaPpdb).toContain('Tidak ada data yang ditampilkan');
    expect(indexTanpaPpdb).toContain('Belum ada pertanyaan yang ditambahkan');
    const kontakKosong = tanpaPpdb.find((p) => p.path === 'kontak.html')!.content;
    expect(kontakKosong).toContain('Belum diatur');
    expect(kontakKosong).not.toContain('mailto:"');
  });
});
