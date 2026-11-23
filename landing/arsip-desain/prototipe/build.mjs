// Membangun halaman statis prototipe landing page dari data contoh di bawah.
// Jalankan: node proyek-terpisah/landing-page/prototipe/build.mjs   (tanpa dependensi, hanya Node bawaan)
// Semua isi adalah CONTOH. Pada sistem sungguhan, setiap blok datang dari CMS (lihat atribut data-cms dan README.md).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const keluar = dirname(fileURLToPath(import.meta.url));

/* ------------------------------------------------------------------ data contoh */
const SEKOLAH = {
  nama: 'Bina Taruna',
  tagline: 'Dari SD sampai SMK',
  email: 'contoh@sekolah.sch.id',
  adminWa: '0812-0000-0000',
  alamat: 'Jalan Contoh No. 1, Kota Contoh, Provinsi Contoh',
  jam: 'Senin sampai Jumat, 07.30 sampai 15.30 WIB',
  ppdbAktif: true,
  ppdbTeks: 'Pendaftaran peserta didik baru tahun ajaran 2027/2028 dibuka.',
  urlPpdb: '#ppdb',
  urlSiakad: '#siakad-login',
};

const JENJANG = [
  {
    kode: 'SD', slug: 'sd', nama: 'Sekolah Dasar',
    ringkas: 'Dasar membaca, menulis, berhitung, dan kebiasaan baik.',
    tujuan: 'Membangun dasar membaca, menulis, dan berhitung, serta kebiasaan baik pada anak di usia emas.',
    daftarTujuan: ['Lancar membaca, menulis, dan berhitung.', 'Terbiasa beribadah, jujur, dan disiplin.', 'Berani bertanya dan senang belajar.', 'Aktif bermain dan bergerak bersama teman.'],
    operator: { nama: 'Nama Operator SD', wa: '0812-0000-0001', email: 'sd@sekolah.sch.id' },
  },
  {
    kode: 'SMP', slug: 'smp', nama: 'Sekolah Menengah Pertama',
    ringkas: 'Menguatkan akademik dan mengenal minat serta bakat.',
    tujuan: 'Menguatkan kemampuan akademik dan membantu siswa mengenali minat dan bakatnya di masa remaja awal.',
    daftarTujuan: ['Menguasai pelajaran inti dengan pemahaman, bukan hafalan.', 'Terlatih bekerja sama dan menyampaikan pendapat.', 'Menemukan minat lewat ekstrakurikuler.', 'Siap melanjutkan ke jenjang menengah atas.'],
    operator: { nama: 'Nama Operator SMP', wa: '0812-0000-0002', email: 'smp@sekolah.sch.id' },
  },
  {
    kode: 'MTs', slug: 'mts', nama: 'Madrasah Tsanawiyah',
    ringkas: 'Pelajaran umum dan pendidikan agama berjalan bersama.',
    tujuan: 'Memadukan pelajaran umum dan pendidikan agama agar siswa kuat dalam ilmu dan akhlak.',
    daftarTujuan: ['Memahami dasar-dasar ibadah dan akhlak dalam keseharian.', 'Menguasai pelajaran umum sesuai kurikulum.', 'Terbiasa membaca dan memahami Al-Quran.', 'Tumbuh sebagai pribadi yang santun dan bertanggung jawab.'],
    operator: { nama: 'Nama Operator MTs', wa: '0812-0000-0003', email: 'mts@sekolah.sch.id' },
  },
  {
    kode: 'SMA', slug: 'sma', nama: 'Sekolah Menengah Atas',
    ringkas: 'Peminatan dan persiapan menuju perguruan tinggi.',
    tujuan: 'Mempersiapkan siswa menuju perguruan tinggi dan dunia kerja lewat pilihan peminatan yang sesuai minatnya.',
    daftarTujuan: ['Memilih peminatan berdasarkan minat dan kemampuan.', 'Terbiasa menulis, meneliti, dan mempresentasikan gagasan.', 'Mendapat bimbingan memilih jurusan kuliah.', 'Aktif dalam organisasi dan kegiatan sosial.'],
    jurusan: ['IPA', 'IPS', 'Bahasa'],
    operator: { nama: 'Nama Operator SMA', wa: '0812-0000-0004', email: 'sma@sekolah.sch.id' },
  },
  {
    kode: 'SMK', slug: 'smk', nama: 'Sekolah Menengah Kejuruan',
    ringkas: 'Keterampilan kerja lewat praktik dan magang.',
    tujuan: 'Membekali siswa dengan keterampilan kerja yang diuji lewat praktik di bengkel, laboratorium, dan magang di dunia usaha.',
    daftarTujuan: ['Menguasai keterampilan sesuai kompetensi keahlian.', 'Menjalani praktik kerja lapangan di dunia usaha.', 'Mengikuti uji kompetensi keahlian.', 'Siap bekerja, berwirausaha, atau melanjutkan kuliah.'],
    jurusan: ['Teknik Komputer dan Jaringan', 'Akuntansi', 'Teknik Kendaraan Ringan'],
    operator: { nama: 'Nama Operator SMK', wa: '0812-0000-0005', email: 'smk@sekolah.sch.id' },
  },
];

const FASILITAS = [
  { judul: 'Ruang Kelas', jenjang: 'SD SMP MTs SMA SMK' },
  { judul: 'Perpustakaan', jenjang: 'SD SMP MTs SMA SMK' },
  { judul: 'Laboratorium Komputer', jenjang: 'SMP MTs SMA SMK' },
  { judul: 'Laboratorium IPA', jenjang: 'SMP MTs SMA' },
  { judul: 'Lapangan Olahraga', jenjang: 'SD SMP MTs SMA SMK' },
  { judul: 'Musala', jenjang: 'SD SMP MTs SMA SMK' },
  { judul: 'Ruang UKS', jenjang: 'SD SMP MTs SMA SMK' },
  { judul: 'Aula Serbaguna', jenjang: 'SD SMP MTs SMA SMK' },
  { judul: 'Bengkel Praktik', jenjang: 'SMK' },
  { judul: 'Taman Bermain', jenjang: 'SD' },
];

const PENGUMUMAN = [
  { judul: 'Jadwal dan persyaratan pendaftaran peserta didik baru 2027/2028', tanggal: '3 November 2026', info: 'Berlaku sampai 30 Januari 2027', sematan: true },
  { judul: 'Pembagian rapor tengah semester ganjil', tanggal: '28 Oktober 2026', info: 'Semua jenjang' },
  { judul: 'Pembayaran SPP bulan November', tanggal: '1 November 2026', info: 'Lewat kasir sekolah' },
  { judul: 'Libur akhir semester ganjil', tanggal: '24 Oktober 2026', info: 'Semua jenjang' },
];

const PRESTASI = [
  { tahun: '2026', judul: 'Juara 1 Olimpiade Sains tingkat kabupaten', nama: 'Nama Siswa', jenjang: 'SMP', tingkat: 'Kabupaten' },
  { tahun: '2026', judul: 'Juara 2 Lomba Kompetensi Siswa bidang jaringan', nama: 'Nama Siswa', jenjang: 'SMK', tingkat: 'Provinsi' },
  { tahun: '2025', judul: 'Juara harapan lomba pidato bahasa Arab', nama: 'Nama Siswa', jenjang: 'MTs', tingkat: 'Kabupaten' },
  { tahun: '2025', judul: 'Medali perunggu kejuaraan pencak silat', nama: 'Nama Siswa', jenjang: 'SMA', tingkat: 'Nasional' },
];

const BERITA = [
  { judul: 'Siswa Bina Taruna mengikuti lomba sains tingkat kabupaten', tanggal: '2 November 2026', ringkas: 'Tiga siswa mewakili sekolah dan membawa pulang dua medali.' },
  { judul: 'Jumat bersih serentak di kelima jenjang', tanggal: '30 Oktober 2026', ringkas: 'Siswa, guru, dan staf membersihkan lingkungan sekolah bersama.' },
  { judul: 'Kunjungan industri siswa SMK ke perusahaan mitra', tanggal: '22 Oktober 2026', ringkas: 'Siswa melihat langsung proses kerja yang mereka pelajari di kelas.' },
];

const ARTIKEL = [
  { judul: 'Cara menemani anak belajar di rumah tanpa memarahi', penulis: 'Tim Guru Bina Taruna', waktu: '4 menit baca', ringkas: 'Tiga kebiasaan kecil yang membuat jam belajar di rumah lebih tenang bagi anak dan orang tua.' },
  { judul: 'Memilih jurusan SMA: pertanyaan yang perlu dijawab dulu', penulis: 'Nama Penulis', waktu: '5 menit baca', ringkas: 'Sebelum membandingkan jurusan, kenali dulu pelajaran yang membuat anak betah berlama-lama.' },
  { judul: 'Menyiapkan anak masuk kelas satu SD', penulis: 'Nama Penulis', waktu: '3 menit baca', ringkas: 'Kesiapan masuk SD lebih banyak soal kebiasaan harian daripada kemampuan membaca.' },
];

/* ------------------------------------------------------------------ ikon garis */
const IKON = {
  panah: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  telepon: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  surel: '<path d="M3 5h18v14H3z"/><path d="M3 6l9 7 9-7"/>',
  lokasi: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  unduh: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  tutup: '<path d="M6 6l12 12M18 6L6 18"/>',
  obrolan: '<path d="M4 5h16v11H9l-5 4z"/>',
  panahBawah: '<path d="M6 9l6 6 6-6"/>',
  kalender: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>',
  piala: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1a3 3 0 0 0 4 3M16 6h4v1a3 3 0 0 1-4 3M12 13v4M8 20h8M10 17h4"/>',
  gambar: '<path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4"/><circle cx="9" cy="9.5" r="1"/>',
  pengguna: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  jam: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  berkas: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>',
};
const ic = (n, kelas = '') => `<svg class="ic ${kelas}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${IKON[n]}</svg>`;
const foto = (label, ekstra = '') => `<div class="foto ${ekstra}" role="img" aria-label="Penanda foto: ${label}">${ic('gambar')}<span>${label}</span></div>`;
const telTautan = (n) => `tel:${n.replace(/[^\d+]/g, '').replace(/^0/, '+62')}`;
const waTautan = (n) => `https://wa.me/${n.replace(/[^\d]/g, '').replace(/^0/, '62')}`;

/* ------------------------------------------------------------------ kerangka halaman */
const NAV = [
  { kunci: 'beranda', label: 'Beranda', href: 'index.html' },
  { kunci: 'program', label: 'Program', sub: true },
  { kunci: 'fasilitas', label: 'Fasilitas', href: 'fasilitas.html' },
  { kunci: 'tentang', label: 'Tentang Kami', href: 'tentang.html' },
  { kunci: 'kontak', label: 'Kontak', href: 'kontak.html' },
];

function nav(aktif, jenjangAktif) {
  const items = NAV.map((n) => {
    if (!n.sub) return `<li><a href="${n.href}"${aktif === n.kunci ? ' aria-current="page"' : ''}>${n.label}</a></li>`;
    const subs = JENJANG.map((j) => `<li><a href="program-${j.slug}.html"${jenjangAktif === j.kode ? ' aria-current="page"' : ''}>${j.kode}<small>${j.nama}</small></a></li>`).join('');
    return `<li class="nav-item">
          <button class="nav-sub-tombol${aktif === 'program' ? ' aktif' : ''}" type="button" aria-expanded="false" aria-controls="sub-program">Program ${ic('panahBawah')}</button>
          <ul class="nav-sub" id="sub-program">${subs}</ul>
        </li>`;
  }).join('\n        ');
  return items;
}

const aksiHeader = `<a class="btn btn--aksen" href="${SEKOLAH.urlPpdb}" data-cms="pengaturan.url_ppdb">PPDB</a>
      <a class="btn btn--garis" href="${SEKOLAH.urlSiakad}" data-cms="pengaturan.url_siakad">${ic('pengguna')}Login SIAKAD</a>`;

function halaman({ berkas, judul, deskripsi, aktif, jenjang, isi }) {
  const attrJenjang = jenjang ? ` data-jenjang="${jenjang.kode.toUpperCase()}"` : '';
  const bar = SEKOLAH.ppdbAktif
    ? `<div class="bar-ppdb" data-cms="pengaturan.tampil_ppdb"><div class="wadah"><span>${SEKOLAH.ppdbTeks}</span><a href="${SEKOLAH.urlPpdb}">Daftar Sekarang</a></div></div>`
    : '';
  const html = `<!doctype html>
<html lang="id"${attrJenjang}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${judul} | ${SEKOLAH.nama}</title>
  <meta name="description" content="${deskripsi}">
  <link rel="stylesheet" href="../tokens.css">
  <link rel="stylesheet" href="landing.css">
  <script src="landing.js" defer></script>
</head>
<body>
  <a class="skip-link" href="#isi">Lewati ke isi halaman</a>
  ${bar}
  <header class="header">
    <div class="wadah">
      <a class="merek" href="index.html" aria-label="${SEKOLAH.nama}, ke beranda">
        <span class="logo" aria-hidden="true">BT</span>
        <span><span class="merek-nama">${SEKOLAH.nama}</span><span class="merek-sub">${SEKOLAH.tagline}</span></span>
      </a>
      <nav class="nav" aria-label="Menu utama">
        <ul class="nav-daftar">
        ${nav(aktif, jenjang && jenjang.kode)}
        </ul>
        <div class="nav-aksi">${aksiHeader}</div>
      </nav>
      <div class="header-aksi">${aksiHeader}</div>
      <button class="menu-btn" type="button" aria-expanded="false" aria-label="Buka menu">${ic('menu', 'ic-buka')}${ic('tutup', 'ic-tutup')}</button>
    </div>
  </header>

  <main id="isi">
${isi}
  </main>

  <footer class="footer">
    <div class="wadah">
      <div class="footer-grid">
        <div>
          <a class="merek" href="index.html"><span class="logo" aria-hidden="true">BT</span><span><span class="merek-nama">${SEKOLAH.nama}</span><span class="merek-sub">${SEKOLAH.tagline}</span></span></a>
          <p>Lima jenjang pendidikan dalam satu yayasan.</p>
        </div>
        <div>
          <h2>Menu</h2>
          <ul>
            <li><a href="index.html">Beranda</a></li>
            <li><a href="fasilitas.html">Fasilitas</a></li>
            <li><a href="tentang.html">Tentang Kami</a></li>
            <li><a href="kontak.html">Kontak</a></li>
            <li><a href="${SEKOLAH.urlSiakad}">Login SIAKAD</a></li>
          </ul>
        </div>
        <div>
          <h2>Program</h2>
          <ul>${JENJANG.map((j) => `<li><a href="program-${j.slug}.html">${j.kode}, ${j.nama}</a></li>`).join('')}</ul>
        </div>
        <div>
          <h2>Hubungi kami</h2>
          <ul class="footer-kontak">
            <li>${ic('surel')}<a href="mailto:${SEKOLAH.email}" data-cms="pengaturan.email">${SEKOLAH.email}</a></li>
            <li>${ic('telepon')}<a href="${telTautan(SEKOLAH.adminWa)}" data-cms="pengaturan.nomor_admin">${SEKOLAH.adminWa}</a></li>
            <li>${ic('lokasi')}<span data-cms="pengaturan.alamat">${SEKOLAH.alamat}</span></li>
          </ul>
        </div>
      </div>
      <div class="footer-bawah">
        <span>Hak cipta ${SEKOLAH.nama}.</span>
        <span>Prototipe desain: semua teks, nama, dan nomor di halaman ini adalah contoh sampai data sekolah dimasukkan lewat CMS.</span>
      </div>
    </div>
  </footer>
</body>
</html>
`;
  writeFileSync(join(keluar, berkas), html);
}

const kepalaHalaman = (judul, deskripsi, remah) => `    <section class="kepala-halaman">
      <div class="wadah">
        <ol class="remah" aria-label="Jejak halaman"><li><a href="index.html">Beranda</a></li>${remah ? `<li>${remah}</li>` : ''}<li aria-current="page">${judul}</li></ol>
        <h1>${judul}</h1>
        <p>${deskripsi}</p>
      </div>
    </section>`;

/* ------------------------------------------------------------------ beranda */
halaman({
  berkas: 'index.html',
  judul: 'Beranda',
  deskripsi: 'Bina Taruna menaungi SD, SMP, MTs, SMA, dan SMK dalam satu yayasan.',
  aktif: 'beranda',
  isi: `
    <section class="hero" data-cms="pengaturan.hero">
      <div class="wadah hero-grid">
        <div>
          <h1>Sekolah yang menemani anak dari SD hingga SMK.</h1>
          <p class="hero-lead">Bina Taruna menaungi lima jenjang dalam satu yayasan, dengan satu tujuan: membentuk siswa yang cakap, berakhlak, dan siap melangkah.</p>
          <div class="hero-aksi">
            <a class="btn btn--aksen" href="${SEKOLAH.urlPpdb}">Daftar PPDB</a>
            <a class="btn btn--garis" href="#program">Lihat Program</a>
          </div>
        </div>
        ${foto('Foto sekolah menyusul (aset dari sekolah)', 'foto--gelap')}
      </div>
    </section>

    <section class="pita" id="program" aria-labelledby="judul-pita" data-cms="jenjang">
      <div class="wadah">
        <h2 class="pita-intro" id="judul-pita">Pilih jenjang untuk melihat tujuan, brosur, dan kontak operator.</h2>
        <ul class="pita-daftar">
          ${JENJANG.map((j) => `<li><a class="pita-tile" href="program-${j.slug}.html"><span class="pita-kode">${j.kode}</span><span class="pita-nama">${j.nama}</span><span class="pita-aksi">Lihat Program ${ic('panah')}</span></a></li>`).join('\n          ')}
        </ul>
      </div>
    </section>

    <section class="seksi seksi--kanvas" aria-labelledby="judul-tentang" data-cms="pengaturan.deskripsi">
      <div class="wadah tentang-grid">
        <h2 class="judul-seksi" id="judul-tentang">Mengenal Bina Taruna</h2>
        <div class="tentang-isi">
          <p>Bina Taruna adalah lembaga pendidikan yang menaungi lima jenjang dalam satu yayasan: SD, SMP, MTs, SMA, dan SMK. Anak dapat belajar di lingkungan dan dengan nilai yang sama sejak kelas satu sampai lulus.</p>
          <p>Di setiap jenjang, guru mendampingi siswa lewat pembelajaran di kelas, kegiatan ekstrakurikuler, serta pembiasaan ibadah dan adab sehari-hari. Orang tua dapat memantau perkembangan anak, mulai dari absensi, nilai, sampai tagihan, lewat SIAKAD.</p>
          <p>Kami percaya sekolah yang baik tidak hanya mengejar nilai. Siswa perlu belajar berpikir, bekerja sama, dan bertanggung jawab. Karena itu kami membuka ruang untuk prestasi akademik, olahraga, seni, dan keterampilan kerja.</p>
          <p><a class="tautan-semua" href="tentang.html">Baca visi, misi, dan sejarah kami ${ic('panah')}</a></p>
        </div>
      </div>
    </section>

    <section class="seksi" aria-label="Pengumuman dan prestasi">
      <div class="wadah dua-lajur">
        <div data-cms="pos.tipe=pengumuman">
          <div class="seksi-kepala"><h2 class="judul-seksi">Pengumuman</h2><a class="tautan-semua" href="#semua-pengumuman">Lihat Semua Data</a></div>
          <ul class="pengumuman">
            ${PENGUMUMAN.map((p) => `<li${p.sematan ? ' class="sematan"' : ''}>
              ${p.sematan ? '<span class="badge">Disematkan</span>' : ''}
              <h3><a href="#pengumuman">${p.judul}</a></h3>
              <p class="meta"><span>${ic('kalender')} ${p.tanggal}</span><span>${p.info}</span></p>
            </li>`).join('\n            ')}
          </ul>
        </div>
        <div data-cms="prestasi">
          <div class="seksi-kepala"><h2 class="judul-seksi">Prestasi</h2><a class="tautan-semua" href="#semua-prestasi">Lihat Semua Data</a></div>
          <ul class="prestasi">
            ${PRESTASI.map((p) => `<li>
              <span class="prestasi-tahun">${p.tahun}</span>
              <h3>${p.judul}</h3>
              <p class="prestasi-meta"><span>${p.nama}, ${p.jenjang}</span><span class="badge">${p.tingkat}</span></p>
            </li>`).join('\n            ')}
          </ul>
        </div>
      </div>
    </section>

    <section class="seksi seksi--kanvas" aria-labelledby="judul-berita" data-cms="pos.tipe=berita">
      <div class="wadah">
        <div class="seksi-kepala"><h2 class="judul-seksi" id="judul-berita">Berita terbaru</h2><a class="tautan-semua" href="#semua-berita">Lihat Semua Data</a></div>
        <div class="berita-grid">
          ${BERITA.map((b) => `<article class="berita">
            ${foto('Gambar sampul berita', 'foto--16x9')}
            <div class="berita-isi">
              <p class="meta">${ic('kalender')} ${b.tanggal}</p>
              <h3><a href="#berita">${b.judul}</a></h3>
              <p>${b.ringkas}</p>
            </div>
          </article>`).join('\n          ')}
        </div>
      </div>
    </section>

    <section class="seksi" aria-labelledby="judul-artikel" data-cms="pos.tipe=artikel">
      <div class="wadah">
        <div class="seksi-kepala"><h2 class="judul-seksi" id="judul-artikel">Artikel</h2><a class="tautan-semua" href="#semua-artikel">Lihat Semua Data</a></div>
        <div class="artikel-daftar">
          ${ARTIKEL.map((a) => `<article class="artikel">
            <p class="meta"><span>${a.penulis}</span><span>${a.waktu}</span></p>
            <h3><a href="#artikel">${a.judul}</a></h3>
            <p>${a.ringkas}</p>
          </article>`).join('\n          ')}
        </div>
      </div>
    </section>

    <section class="cta" id="ppdb" aria-labelledby="judul-cta">
      <div class="wadah">
        <div>
          <h2 id="judul-cta">Pendaftaran peserta didik baru sudah dibuka</h2>
          <p>Pilih jenjang, isi formulir, lalu unggah berkas persyaratan. Setelah mendaftar, Anda bisa melacak status pendaftaran kapan saja.</p>
        </div>
        <div class="cta-aksi">
          <a class="btn btn--aksen" href="${SEKOLAH.urlPpdb}">Daftar Sekarang</a>
          <a class="btn btn--garis" href="${SEKOLAH.urlPpdb}/lacak">Lacak Pendaftaran</a>
        </div>
      </div>
    </section>`,
});

/* ------------------------------------------------------------------ program per jenjang */
for (const j of JENJANG) {
  halaman({
    berkas: `program-${j.slug}.html`,
    judul: `Program ${j.kode}`,
    deskripsi: `Tujuan, foto, brosur, dan kontak operator ${j.kode} ${SEKOLAH.nama}.`,
    aktif: 'program',
    jenjang: j,
    isi: `
    <section class="kepala-program" data-cms="jenjang.${j.slug}">
      <div class="wadah">
        <ol class="remah" aria-label="Jejak halaman"><li><a href="index.html">Beranda</a></li><li><a href="index.html#program">Program</a></li><li aria-current="page">${j.kode}</li></ol>
        <div class="program-judul">
          <span class="kode-besar" aria-hidden="true">${j.kode}</span>
          <div>
            <h1>${j.nama} ${SEKOLAH.nama}</h1>
            <p class="lead">${j.ringkas}</p>
            <div class="hero-aksi">
              <a class="btn btn--putih" href="${SEKOLAH.urlPpdb}">Daftar PPDB ${j.kode}</a>
              <a class="btn btn--garis-putih" href="#brosur">${ic('unduh')}Unduh Brosur</a>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="seksi">
      <div class="wadah program-grid">
        <div class="program-utama">
          <div>
            <h2>Tujuan jenjang</h2>
            <p>${j.tujuan}</p>
            <ul class="tujuan-daftar">${j.daftarTujuan.map((t) => `<li>${t}</li>`).join('')}</ul>
          </div>
          <div data-cms="jenjang.${j.slug}.galeri">
            <h2>Foto kegiatan</h2>
            <div class="galeri">
              ${foto(`Foto kegiatan ${j.kode} 1`)}${foto(`Foto kegiatan ${j.kode} 2`)}${foto(`Foto kegiatan ${j.kode} 3`)}
            </div>
          </div>
          ${j.jurusan ? `<div data-cms="jenjang.${j.slug}.jurusan">
            <h2>${j.kode === 'SMK' ? 'Kompetensi keahlian' : 'Peminatan'}</h2>
            <ul class="jurusan-daftar">${j.jurusan.map((x) => `<li><span>${x}</span><span class="badge badge--garis">Contoh</span></li>`).join('')}</ul>
          </div>` : ''}
        </div>

        <aside class="program-samping" aria-label="Brosur dan kontak">
          <div class="kartu" id="brosur" data-cms="jenjang.${j.slug}.brosur">
            <h2 class="samping-judul">Brosur</h2>
            <div class="berkas">${ic('berkas')}<div><strong>Brosur-${j.kode}-2027.pdf</strong><span>PDF, contoh ukuran 2 MB</span></div></div>
            <a class="btn btn--aksen btn--penuh" href="#unduh-brosur">${ic('unduh')}Unduh Brosur</a>
          </div>
          <div class="kartu" data-cms="jenjang.${j.slug}.operator">
            <h2 class="samping-judul">Kontak operator ${j.kode}</h2>
            <p><strong>${j.operator.nama}</strong></p>
            <p class="meta">Melayani pertanyaan pendaftaran dan informasi ${j.kode}</p>
            <div class="samping-baris">${ic('telepon')}<a href="${telTautan(j.operator.wa)}">${j.operator.wa}</a></div>
            <div class="samping-baris">${ic('surel')}<a href="mailto:${j.operator.email}">${j.operator.email}</a></div>
            <a class="btn btn--garis btn--penuh" style="margin-top:16px" href="${waTautan(j.operator.wa)}">${ic('obrolan')}Hubungi Operator</a>
          </div>
        </aside>
      </div>
    </section>`,
  });
}

/* ------------------------------------------------------------------ fasilitas */
halaman({
  berkas: 'fasilitas.html',
  judul: 'Fasilitas',
  deskripsi: 'Ruang dan sarana yang digunakan siswa Bina Taruna setiap hari.',
  aktif: 'fasilitas',
  isi: `
${kepalaHalaman('Fasilitas', 'Ruang dan sarana yang digunakan siswa setiap hari. Gunakan pilihan jenjang untuk melihat fasilitas yang tersedia di jenjang tertentu.')}
    <section class="seksi" data-cms="fasilitas">
      <div class="wadah">
        <div class="filter" role="group" aria-label="Pilih jenjang">
          <button type="button" data-filter="semua" aria-pressed="true">Semua</button>
          ${JENJANG.map((j) => `<button type="button" data-filter="${j.kode}" aria-pressed="false">${j.kode}</button>`).join('\n          ')}
        </div>
        <div class="fasilitas-grid">
          ${FASILITAS.map((f) => `<figure class="fasilitas-kartu" data-jenjang="${f.jenjang}">
            ${foto(`Foto ${f.judul}`)}
            <h2>${f.judul}</h2>
          </figure>`).join('\n          ')}
        </div>
      </div>
    </section>`,
});

/* ------------------------------------------------------------------ tentang kami */
halaman({
  berkas: 'tentang.html',
  judul: 'Tentang Kami',
  deskripsi: 'Visi, misi, dan sejarah Bina Taruna.',
  aktif: 'tentang',
  isi: `
${kepalaHalaman('Tentang Kami', 'Visi, misi, dan perjalanan Bina Taruna sebagai satu yayasan dengan lima jenjang pendidikan.')}
    <section class="seksi">
      <div class="wadah tentang-halaman">
        <div class="tentang-blok" data-cms="pengaturan.visi">
          <h2>Visi</h2>
          <div class="visi"><p>Menjadi lembaga pendidikan yang melahirkan lulusan berilmu, berakhlak, dan siap berkontribusi bagi masyarakat.</p></div>
        </div>
        <div class="tentang-blok" data-cms="pengaturan.misi">
          <h2>Misi</h2>
          <ul class="misi-daftar">
            <li>Menyelenggarakan pembelajaran yang bermutu dan menyenangkan di setiap jenjang.</li>
            <li>Menanamkan kebiasaan ibadah, kejujuran, dan adab dalam kegiatan sekolah sehari-hari.</li>
            <li>Mengembangkan minat, bakat, dan keterampilan kerja siswa lewat kegiatan di luar kelas.</li>
            <li>Bekerja sama dengan orang tua dan dunia usaha untuk mendukung perkembangan siswa.</li>
          </ul>
        </div>
        <div class="tentang-blok" data-cms="pengaturan.sejarah">
          <h2>Sejarah</h2>
          <div class="sejarah-grid">
            <ol class="garis-waktu">
              <li><strong>20XX</strong><p>Yayasan berdiri dan membuka jenjang pertama. Isi dengan sejarah sebenarnya.</p></li>
              <li><strong>20XX</strong><p>Jenjang kedua dibuka untuk melanjutkan siswa lulusan jenjang pertama.</p></li>
              <li><strong>20XX</strong><p>Jenjang menengah atas dan kejuruan dibuka.</p></li>
              <li><strong>2026</strong><p>Sekolah memakai SIAKAD untuk mengelola data siswa, nilai, dan keuangan di kelima jenjang.</p></li>
            </ol>
            ${foto('Foto sejarah sekolah', 'foto--gelap')}
          </div>
        </div>
      </div>
    </section>`,
});

/* ------------------------------------------------------------------ kontak */
halaman({
  berkas: 'kontak.html',
  judul: 'Kontak',
  deskripsi: 'Email sekolah, nomor admin, alamat, dan kontak operator tiap jenjang.',
  aktif: 'kontak',
  isi: `
${kepalaHalaman('Kontak', 'Hubungi admin sekolah untuk pertanyaan umum, atau operator jenjang untuk informasi pendaftaran.')}
    <section class="seksi">
      <div class="wadah">
        <div class="kontak-grid" data-cms="pengaturan.kontak">
          <div class="kontak-kartu-daftar">
            <div class="kartu kontak-kartu"><span class="kontak-ikon">${ic('surel')}</span><h2>Email sekolah</h2><a href="mailto:${SEKOLAH.email}">${SEKOLAH.email}</a></div>
            <div class="kartu kontak-kartu"><span class="kontak-ikon">${ic('telepon')}</span><h2>Nomor admin</h2><a href="${telTautan(SEKOLAH.adminWa)}">${SEKOLAH.adminWa}</a><a class="btn btn--aksen" href="${waTautan(SEKOLAH.adminWa)}">${ic('obrolan')}Chat WhatsApp</a></div>
            <div class="kartu kontak-kartu"><span class="kontak-ikon">${ic('lokasi')}</span><h2>Alamat</h2><p>${SEKOLAH.alamat}</p></div>
            <div class="kartu kontak-kartu"><span class="kontak-ikon">${ic('jam')}</span><h2>Jam layanan</h2><p>${SEKOLAH.jam}</p></div>
          </div>
          ${foto('Peta lokasi sekolah (sematan Google Maps)', 'foto--gelap kontak-peta')}
        </div>

        <div class="tabel-bungkus" data-cms="jenjang.operator">
          <h2 class="judul-seksi" style="margin-bottom:16px">Operator tiap jenjang</h2>
          <table class="tabel">
            <thead><tr><th scope="col">Jenjang</th><th scope="col">Operator</th><th scope="col">Nomor</th><th scope="col">Email</th></tr></thead>
            <tbody>
              ${JENJANG.map((j) => `<tr><td>${j.kode}</td><td data-label="Operator">${j.operator.nama}</td><td data-label="Nomor"><a href="${telTautan(j.operator.wa)}">${j.operator.wa}</a></td><td data-label="Email"><a href="mailto:${j.operator.email}">${j.operator.email}</a></td></tr>`).join('\n              ')}
            </tbody>
          </table>
        </div>
      </div>
    </section>`,
});

console.log('Selesai: 9 halaman ditulis ke', keluar);
