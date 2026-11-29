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
  tentang_foto_url: 'assets/foto-bintar.jpeg',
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
  sosial_whatsapp: 'https://wa.me/6281200000000',
  sosial_facebook: 'https://facebook.com/binatarunajaya',
  sosial_instagram: 'https://instagram.com/binatarunajaya',
  sosial_youtube: '',
  sosial_tiktok: '',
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
  hero_foto_url: null,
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
        {
          id: 'pos-2',
          slug: 'juara-olimpiade-sains',
          tipe: 'PRESTASI',
          judul: 'Juara Olimpiade Sains',
          ringkasan: 'Siswa meraih medali emas.',
          isi: 'Selamat atas capaian membanggakan.',
          penulis: 'Redaksi',
          waktu_baca: '2 menit baca',
          sampul_url: null,
          disematkan: false,
          berlaku_sampai: null,
          status: 'TERBIT',
          published_at: '2026-11-25T00:00:00.000Z',
          id_penulis_user: null,
          created_at: '2026-11-25T00:00:00.000Z',
          updated_at: '2026-11-25T00:00:00.000Z',
        },
      ],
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
    expect(paths).toContain('pos/juara-olimpiade-sains.html');
    expect(paths).not.toContain('prestasi.html');

    const indexHtml = pages.find((p) => p.path === 'index.html')!.content;
    expect(indexHtml).not.toContain('<script>alert(1)</script>');
    expect(indexHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(indexHtml).toContain('Disematkan');
    expect(indexHtml).toContain('data-filter-tags="Prestasi"');
    expect(indexHtml).toContain('href="pos/juara-olimpiade-sains.html"');
    expect(indexHtml).not.toContain('href="prestasi.html"');
    expect(indexHtml).toContain('assets/foto-bintar.jpeg');
    expect(indexHtml).toContain('class="ft__top"');
    expect(indexHtml).toContain('src="assets/logo-bintar-putih.png"');
    expect(indexHtml).toContain('class="ft__sos"');
    expect(indexHtml).toContain('https://facebook.com/binatarunajaya');
    expect(indexHtml).toContain('https://instagram.com/binatarunajaya');
    expect(indexHtml).toContain('class="ft__itlc"');
    expect(indexHtml).toContain('src="assets/powered-by-itlc.png"');

    // Regresi bug filter Prestasi: regex split di LANDING_JS wajib /\s+/ (bukan /s+/)
    expect(LANDING_JS).toContain('raw.split(/\\s+/)');
    expect(LANDING_JS).not.toContain('raw.split(/s+/)');

    const posIndexHtml = pages.find((p) => p.path === 'pos/index.html')!.content;
    expect(posIndexHtml).toContain('data-filter="Prestasi"');
    expect(posIndexHtml).toContain('src="../assets/logo-bintar-putih.png"');
    expect(posIndexHtml).toContain('src="../assets/powered-by-itlc.png"');

    const posPrestasiHtml = pages.find((p) => p.path === 'pos/juara-olimpiade-sains.html')!.content;
    expect(posPrestasiHtml).toContain('<span aria-current="page">Prestasi</span>');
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
    expect(smpHtml).toContain('class="ph__dekor"');
    expect(smpHtml).not.toContain('class="ph__media"');
    expect(smpHtml).not.toContain('class="cr"');

    const sdHtml = pages.find((p) => p.path === 'program/sd.html')!.content;
    expect(sdHtml).toContain('../assets/logo-program-sd.png');
    expect(sdHtml).toContain('class="ph__dekor"');
    expect(sdHtml).not.toContain('class="ph__media"');
    expect(sdHtml).not.toContain('class="cr"');

    const mtsHtml = pages.find((p) => p.path === 'program/mts.html')!.content;
    expect(mtsHtml).toContain('../assets/logo-program-mts.png');
    expect(mtsHtml).toContain('class="ph__dekor"');
    expect(mtsHtml).not.toContain('class="ph__media"');
    expect(mtsHtml).not.toContain('class="cr"');

    const smaHtml = pages.find((p) => p.path === 'program/sma.html')!.content;
    expect(smaHtml).toContain('../assets/logo-program-sma.png');
    expect(smaHtml).toContain('class="ph__dekor"');
    expect(smaHtml).not.toContain('class="ph__media"');
    expect(smaHtml).not.toContain('class="cr"');

    const smkTrHtml = pages.find((p) => p.path === 'program/smk-tr.html')!.content;
    const smkBmHtml = pages.find((p) => p.path === 'program/smk-bm.html')!.content;
    expect(smkTrHtml).toContain('../assets/logo-program-smk.png');
    expect(smkTrHtml).toContain('class="ph__dekor"');
    expect(smkTrHtml).not.toContain('class="cr"');
    expect(smkBmHtml).toContain('../assets/logo-program-smk.png');
    expect(smkBmHtml).toContain('class="ph__dekor"');
    expect(smkBmHtml).not.toContain('class="cr"');

    // Hero halaman program: ukuran konsisten & posisi foto sedikit turun ke bawah
    expect(LANDING_CSS).toContain('min-height: 320px;');
    expect(LANDING_CSS).toContain('object-position: center 35%;');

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
      fasilitasAktif: [],
    });
    const indexTanpaPpdb = tanpaPpdb.find((p) => p.path === 'index.html')!.content;
    expect(indexTanpaPpdb).not.toContain('id="bar-ppdb"');
    expect(indexTanpaPpdb).toContain('Tidak ada data yang ditampilkan');
    expect(indexTanpaPpdb).toContain('Belum ada pertanyaan yang ditambahkan');
    const kontakKosong = tanpaPpdb.find((p) => p.path === 'kontak.html')!.content;
    expect(kontakKosong).toContain('Belum diatur');
    expect(kontakKosong).not.toContain('mailto:"');

    // Gambar hero program dikendalikan dari CMS (hero_foto_url): dapat diganti atau dikosongkan ke dekorasi bawaan
    const customHeroPages = renderStaticSite({
      pengaturan: BASE_PENGATURAN,
      programs: PROGRAMS.map((p) =>
        p.slug === 'smk-tr'
          ? { ...p, hero_foto_url: '/uploads/hero-smk-tr.jpg' }
          : p.slug === 'sd'
            ? { ...p, hero_foto_url: null }
            : p,
      ),
      posTerbit: [],
      fasilitasAktif: [],
    });
    const smkCustom = customHeroPages.find((p) => p.path === 'program/smk-tr.html')!.content;
    expect(smkCustom).toContain('class="ph__media"');
    expect(smkCustom).toContain('src="/uploads/hero-smk-tr.jpg"');
    expect(smkCustom).not.toContain('class="ph__dekor"');
    const sdKosong = customHeroPages.find((p) => p.path === 'program/sd.html')!.content;
    expect(sdKosong).toContain('class="ph__dekor"');
    expect(sdKosong).not.toContain('class="ph__media"');
  });

  it('menyematkan query ?v=<hash> pada favicon, CSS/JS, footer, dan aset bawaan assets/ tanpa mengubah /uploads/ atau URL luar', () => {
    const pages = renderStaticSite({
      pengaturan: {
        ...BASE_PENGATURAN,
        logo_url: 'assets/logo-bintar.png',
        hero_foto_url: 'assets/foto-gerbang.jpeg',
        tentang_foto_url: '/uploads/tentang-custom.webp',
        sejarah_foto_url: 'assets/foto-sekolah.jpeg',
      },
      programs: PROGRAMS,
      posTerbit: [],
      fasilitasAktif: [
        {
          id: 'fas-1',
          judul: 'Perpustakaan',
          gambar_url: '/uploads/perpus.jpg',
          jenjang_slugs: ['sd'],
          urutan: 1,
          aktif: true,
          created_at: '2026-11-24T00:00:00.000Z',
          updated_at: '2026-11-24T00:00:00.000Z',
        },
      ],
      assetHashes: {
        'assets/logo-bintar.png': 'aaaa111122',
        'assets/logo-bintar-putih.png': 'eeee999900',
        'assets/powered-by-itlc.png': 'ffff112233',
        'assets/foto-gerbang.jpeg': 'bbbb333344',
        'assets/foto-sekolah.jpeg': 'cccc555566',
        'assets/logo-program-smp.png': 'dddd777788',
      },
    });

    const indexHtml = pages.find((p) => p.path === 'index.html')!.content;
    expect(indexHtml).toContain('<link rel="icon" type="image/png" href="assets/logo-bintar.png?v=aaaa111122" />');
    expect(indexHtml).toContain('<img src="assets/logo-bintar.png?v=aaaa111122" alt="Logo Bina Taruna" />');
    expect(indexHtml).toContain('<img src="assets/logo-bintar-putih.png?v=eeee999900" alt="Logo Bina Taruna" />');
    expect(indexHtml).toContain('<img src="assets/powered-by-itlc.png?v=ffff112233"');
    expect(indexHtml).toContain('src="assets/foto-gerbang.jpeg?v=bbbb333344"');
    expect(indexHtml).toContain('src="/uploads/tentang-custom.webp"');
    expect(indexHtml).not.toContain('tentang-custom.webp?v=');
    expect(indexHtml).toMatch(/assets\/tokens\.css\?v=[a-f0-9]{10}/);
    expect(indexHtml).toMatch(/assets\/landing\.css\?v=[a-f0-9]{10}/);
    expect(indexHtml).toMatch(/assets\/landing\.js\?v=[a-f0-9]{10}/);

    const smpHtml = pages.find((p) => p.path === 'program/smp.html')!.content;
    expect(smpHtml).toContain('<link rel="icon" type="image/png" href="../assets/logo-bintar.png?v=aaaa111122" />');
    expect(smpHtml).toContain('src="../assets/logo-program-smp.png?v=dddd777788"');
    expect(smpHtml).toContain('src="../assets/logo-bintar-putih.png?v=eeee999900"');

    const tentangHtml = pages.find((p) => p.path === 'tentang.html')!.content;
    expect(tentangHtml).toContain('src="assets/foto-sekolah.jpeg?v=cccc555566"');

    const fasilitasHtml = pages.find((p) => p.path === 'fasilitas.html')!.content;
    expect(fasilitasHtml).toContain('data-lb-src="/uploads/perpus.jpg"');
    expect(fasilitasHtml).not.toContain('perpus.jpg?v=');
  });
});
