import { createRequire } from 'node:module';

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
const requireHere = createRequire(import.meta.url);
const bcrypt = requireApi('bcryptjs');
const { PrismaClient } = requireHere('../apps/api/src/generated/client');

const prisma = new PrismaClient();

async function main() {
  const users = [
    {
      username: 'superadmin',
      email: 'admin@contoh-yayasan.sch.id',
      nama_lengkap: 'Super Admin Yayasan',
      password: process.env.SEED_SUPERADMIN_PASSWORD ?? 'AdminCms123!',
      role: 'SUPER_ADMIN',
      jenjang_slug: null,
    },
    {
      username: 'editor',
      email: 'editor@contoh-yayasan.sch.id',
      nama_lengkap: 'Editor Konten Sekolah',
      password: process.env.SEED_EDITOR_PASSWORD ?? 'EditorCms123!',
      role: 'EDITOR',
      jenjang_slug: null,
    },
    {
      username: 'operator.sd',
      email: 'sd@sekolah.sch.id',
      nama_lengkap: 'Operator Program SD',
      password: process.env.SEED_OPERATOR_PASSWORD ?? 'OperatorSd123!',
      role: 'OPERATOR_JENJANG',
      jenjang_slug: 'sd',
    },
  ];

  const userMap = new Map();
  for (const u of users) {
    const hash = await bcrypt.hash(u.password, 10);
    const saved = await prisma.cmsUser.upsert({
      where: { username: u.username },
      update: {
        email: u.email,
        nama_lengkap: u.nama_lengkap,
        role: u.role,
        jenjang_slug: u.jenjang_slug,
        aktif: true,
      },
      create: {
        username: u.username,
        email: u.email,
        nama_lengkap: u.nama_lengkap,
        password_hash: hash,
        role: u.role,
        jenjang_slug: u.jenjang_slug,
        aktif: true,
      },
    });
    userMap.set(u.username, saved);
  }

  await prisma.pengaturanSekolah.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      nama_yayasan: 'YAYASAN PENDIDIKAN BINA TARUNA JAYA',
      subjudul_yayasan: 'MEDAN',
      nama_singkat: 'Bina Taruna',
      tagline: 'Dari SD sampai SMK',
      logo_url: 'assets/logo-bintar.png',
      hero_judul: 'Sekolah yang menemani anak dari SD hingga SMK.',
      hero_subjudul:
        'Bina Taruna menaungi lima jenjang dalam satu yayasan. Anak belajar dengan nilai dan lingkungan yang sama sejak kelas satu sampai lulus.',
      hero_foto_url: 'assets/foto-gerbang.jpeg',
      tentang_judul: 'Tentang Bina Taruna Jaya',
      tentang_foto_url: 'assets/foto-sekolah.jpeg',
      tentang_paragraf: [
        'Bina Taruna adalah lembaga pendidikan yang menaungi lima jenjang dalam satu yayasan: SD, SMP, MTs, SMA, dan SMK. Anak dapat belajar di lingkungan dan dengan nilai yang sama sejak kelas satu sampai lulus.',
        'Di setiap jenjang, guru mendampingi siswa lewat pembelajaran di kelas, kegiatan ekstrakurikuler, serta pembiasaan ibadah dan adab sehari-hari. Orang tua dapat memantau perkembangan anak, mulai dari absensi, nilai, sampai tagihan, lewat SIAKAD.',
        'Kami percaya sekolah yang baik tidak hanya mengejar nilai. Siswa perlu belajar berpikir, bekerja sama, dan bertanggung jawab. Karena itu kami membuka ruang untuk prestasi akademik, olahraga, seni, dan keterampilan kerja.',
      ],
      visi: 'Menjadi lembaga pendidikan yang melahirkan lulusan berilmu, berakhlak, dan siap berkontribusi bagi masyarakat.',
      misi: [
        'Menyelenggarakan pembelajaran yang bermutu dan menyenangkan.',
        'Membiasakan ibadah dan adab dalam kehidupan sehari-hari.',
        'Mengembangkan minat dan keterampilan kerja siswa.',
        'Bekerja sama dengan orang tua dan dunia usaha.',
      ],
      sejarah: [
        {
          tahun: '20XX',
          judul: 'Yayasan berdiri',
          deskripsi: 'Yayasan Pendidikan Bina Taruna didirikan dan membuka jenjang pertamanya.',
        },
        {
          tahun: '20XX',
          judul: 'Jenjang berikutnya dibuka',
          deskripsi: 'Yayasan menambah jenjang sehingga siswa dapat melanjutkan di lingkungan yang sama.',
        },
        {
          tahun: '20XX',
          judul: 'Jenjang menengah atas dan kejuruan dibuka',
          deskripsi: 'SMA dan SMK dibuka, melengkapi lima jenjang dalam satu yayasan.',
        },
        {
          tahun: '2026',
          judul: 'Sekolah memakai SIAKAD',
          deskripsi: 'Absensi, nilai, dan tagihan dapat dipantau orang tua lewat satu sistem.',
        },
      ],
      sejarah_foto_url: 'assets/foto-sekolah.jpeg',
      faq: [
        {
          pertanyaan: 'Kapan pendaftaran peserta didik baru dibuka?',
          jawaban:
            'Pendaftaran tahun ajaran 2027/2028 sudah dibuka dan berlaku sampai 30 Januari 2027. Pendaftaran dilakukan lewat aplikasi PPDB.',
        },
        {
          pertanyaan: 'Jenjang apa saja yang ada di Bina Taruna?',
          jawaban:
            'Bina Taruna memiliki SD, SMP, MTs, SMA, SMK-TR, dan SMK-BM dalam satu yayasan. Tujuan dan kontak operator tiap jenjang ada di halaman Program.',
        },
        {
          pertanyaan: 'Di mana saya bisa melihat brosur dan informasi biaya?',
          jawaban:
            'Brosur tiap jenjang ada di halaman Program masing-masing. Untuk informasi biaya, silakan hubungi operator jenjang yang dituju.',
        },
        {
          pertanyaan: 'Bagaimana orang tua memantau perkembangan anak?',
          jawaban:
            'Orang tua dapat memantau absensi, nilai, dan tagihan lewat SIAKAD. Masuk dengan tombol Login SIAKAD di bagian atas halaman.',
        },
        {
          pertanyaan: 'Apakah tersedia kegiatan ekstrakurikuler?',
          jawaban:
            'Setiap jenjang menyelenggarakan kegiatan ekstrakurikuler. Daftar kegiatan dapat ditanyakan kepada operator jenjang.',
        },
        {
          pertanyaan: 'Siapa yang dapat dihubungi jika ada pertanyaan?',
          jawaban:
            'Hubungi operator jenjang lewat WhatsApp atau email. Nomor dan alamat email lengkap ada di halaman Kontak.',
        },
      ],
      email: 'contoh@sekolah.sch.id',
      nomor_admin: '0812-0000-0000',
      alamat: 'Jl. Contoh Alamat No. 1, Kecamatan, Kota',
      jam_layanan: 'Senin sampai Jumat, 07.30 sampai 15.00',
      peta_embed_url: null,
      tampil_ppdb: true,
      ppdb_teks_bilah: 'Pendaftaran peserta didik baru tahun ajaran 2027/2028 dibuka.',
      ppdb_judul_cta: 'Pendaftaran peserta didik baru sudah dibuka',
      ppdb_deskripsi_cta: 'Tahun ajaran 2027/2028 untuk jenjang SD sampai SMK. Pendaftaran dilakukan lewat aplikasi PPDB.',
      url_ppdb: '#ppdb',
      url_lacak_ppdb: '#ppdb-lacak',
      url_siakad: '#siakad-login',
      perlu_publikasi: true,
    },
  });

  const programs = [
    {
      slug: 'sd',
      kode: 'SD',
      tema_jenjang: 'SD',
      nama: 'Sekolah Dasar',
      judul: 'Sekolah Dasar Bina Taruna',
      ringkas: 'Membangun dasar membaca, menulis, berhitung, dan kebiasaan baik di usia emas.',
      tujuan:
        'Pada usia emas, anak belajar paling cepat dari kebiasaan sehari-hari. SD Bina Taruna menata pembelajaran agar anak lancar membaca, menulis, dan berhitung, serta terbiasa beribadah, jujur, dan disiplin.',
      butir_tujuan: [
        'Lancar membaca, menulis, dan berhitung.',
        'Terbiasa beribadah, jujur, dan disiplin.',
        'Berani bertanya dan senang belajar.',
        'Aktif bermain dan bergerak.',
      ],
      peminatan: [],
      galeri: [],
      brosur_nama: 'Brosur-SD-Bina-Taruna.pdf',
      brosur_ukuran: '2,4 MB',
      operator_nama: 'Nama Operator SD',
      operator_wa: '0812-0000-0001',
      operator_email: 'sd@sekolah.sch.id',
      urutan: 1,
    },
    {
      slug: 'smp',
      kode: 'SMP',
      tema_jenjang: 'SMP',
      nama: 'Sekolah Menengah Pertama',
      judul: 'Sekolah Menengah Pertama Bina Taruna',
      ringkas: 'Menguatkan kemampuan akademik dan membantu siswa mengenali minat dan bakat.',
      tujuan:
        'Di masa remaja awal, siswa mulai menentukan cara belajar dan pergaulan. SMP Bina Taruna memperkuat pelajaran inti dan memberi ruang bagi siswa untuk mencoba berbagai kegiatan sampai menemukan minatnya.',
      butir_tujuan: [
        'Menguasai pelajaran inti dengan pemahaman.',
        'Terlatih bekerja sama dan menyampaikan pendapat.',
        'Menemukan minat lewat ekstrakurikuler.',
        'Siap melanjutkan ke jenjang atas.',
      ],
      peminatan: [],
      galeri: [],
      brosur_nama: 'Brosur-SMP-Bina-Taruna.pdf',
      brosur_ukuran: '2,1 MB',
      operator_nama: 'Nama Operator SMP',
      operator_wa: '0812-0000-0002',
      operator_email: 'smp@sekolah.sch.id',
      urutan: 2,
    },
    {
      slug: 'mts',
      kode: 'MTs',
      tema_jenjang: 'MTS',
      nama: 'Madrasah Tsanawiyah',
      judul: 'Madrasah Tsanawiyah Bina Taruna',
      ringkas: 'Memadukan pelajaran umum dan pendidikan agama agar siswa kuat ilmu dan akhlak.',
      tujuan:
        'MTs Bina Taruna memadukan kurikulum pelajaran umum dengan pendidikan agama. Siswa belajar memahami ibadah dan akhlak sambil tetap mengikuti pelajaran umum setara jenjang menengah pertama.',
      butir_tujuan: [
        'Memahami dasar ibadah dan akhlak.',
        'Menguasai pelajaran umum.',
        'Terbiasa membaca dan memahami Al-Quran.',
        'Tumbuh santun dan bertanggung jawab.',
      ],
      peminatan: [],
      galeri: [],
      brosur_nama: 'Brosur-MTs-Bina-Taruna.pdf',
      brosur_ukuran: '2,2 MB',
      operator_nama: 'Nama Operator MTs',
      operator_wa: '0812-0000-0003',
      operator_email: 'mts@sekolah.sch.id',
      urutan: 3,
    },
    {
      slug: 'sma',
      kode: 'SMA',
      tema_jenjang: 'SMA',
      nama: 'Sekolah Menengah Atas',
      judul: 'Sekolah Menengah Atas Bina Taruna',
      ringkas: 'Mempersiapkan siswa menuju perguruan tinggi dan dunia kerja.',
      tujuan:
        'SMA Bina Taruna menyiapkan siswa melanjutkan ke perguruan tinggi maupun dunia kerja. Siswa memilih peminatan sesuai minat dan dibimbing sejak kelas awal dalam merencanakan langkah setelah lulus.',
      butir_tujuan: [
        'Memilih peminatan sesuai minat.',
        'Terbiasa menulis, meneliti, dan mempresentasikan gagasan.',
        'Mendapat bimbingan memilih jurusan kuliah.',
        'Aktif berorganisasi.',
      ],
      peminatan: [
        { nama: 'IPA', keterangan: 'Matematika, Fisika, Kimia, Biologi' },
        { nama: 'IPS', keterangan: 'Ekonomi, Geografi, Sosiologi, Sejarah' },
        { nama: 'Bahasa', keterangan: 'Sastra, bahasa asing, antropologi' },
      ],
      galeri: [],
      brosur_nama: 'Brosur-SMA-Bina-Taruna.pdf',
      brosur_ukuran: '2,6 MB',
      operator_nama: 'Nama Operator SMA',
      operator_wa: '0812-0000-0004',
      operator_email: 'sma@sekolah.sch.id',
      urutan: 4,
    },
    {
      slug: 'smk-tr',
      kode: 'SMK-TR',
      tema_jenjang: 'SMKTR',
      nama: 'Sekolah Menengah Kejuruan',
      judul: 'SMK-TR Bina Taruna',
      ringkas: 'Membekali siswa dengan keterampilan teknis lewat praktik dan magang.',
      tujuan:
        'SMK-TR Bina Taruna membekali siswa dengan keterampilan teknis yang dipelajari lewat praktik di bengkel dan laboratorium, dilanjutkan dengan praktik kerja di dunia usaha.',
      butir_tujuan: [
        'Menguasai keterampilan sesuai kompetensi keahlian.',
        'Menjalani praktik kerja lapangan.',
        'Mengikuti uji kompetensi keahlian.',
        'Siap bekerja, berwirausaha, atau kuliah.',
      ],
      peminatan: [
        { nama: 'Kompetensi Keahlian 1', keterangan: '' },
        { nama: 'Kompetensi Keahlian 2', keterangan: '' },
        { nama: 'Kompetensi Keahlian 3', keterangan: '' },
      ],
      galeri: [],
      brosur_nama: 'Brosur-SMK-TR-Bina-Taruna.pdf',
      brosur_ukuran: '3,0 MB',
      operator_nama: 'Nama Operator SMK-TR',
      operator_wa: '0812-0000-0005',
      operator_email: 'smk-tr@sekolah.sch.id',
      urutan: 5,
    },
    {
      slug: 'smk-bm',
      kode: 'SMK-BM',
      tema_jenjang: 'SMKBM',
      nama: 'Sekolah Menengah Kejuruan',
      judul: 'SMK-BM Bina Taruna',
      ringkas: 'Membekali siswa dengan keterampilan usaha dan pengelolaan lewat praktik dan magang.',
      tujuan:
        'SMK-BM Bina Taruna membekali siswa dengan keterampilan usaha dan pengelolaan yang dipelajari lewat praktik, dilanjutkan dengan praktik kerja di dunia usaha.',
      butir_tujuan: [
        'Menguasai keterampilan sesuai kompetensi keahlian.',
        'Menjalani praktik kerja lapangan.',
        'Mengikuti uji kompetensi keahlian.',
        'Siap bekerja, berwirausaha, atau kuliah.',
      ],
      peminatan: [
        { nama: 'Kompetensi Keahlian 1', keterangan: '' },
        { nama: 'Kompetensi Keahlian 2', keterangan: '' },
        { nama: 'Kompetensi Keahlian 3', keterangan: '' },
      ],
      galeri: [],
      brosur_nama: 'Brosur-SMK-BM-Bina-Taruna.pdf',
      brosur_ukuran: '2,8 MB',
      operator_nama: 'Nama Operator SMK-BM',
      operator_wa: '0812-0000-0006',
      operator_email: 'smk-bm@sekolah.sch.id',
      urutan: 6,
    },
  ];

  for (const p of programs) {
    await prisma.programJenjang.upsert({
      where: { slug: p.slug },
      update: {},
      create: p,
    });
  }

  const editorId = userMap.get('editor')?.id ?? null;

  const posList = [
    {
      slug: 'pendaftaran-peserta-didik-baru-ta-2027-2028-dibuka',
      tipe: 'PENGUMUMAN',
      judul: 'Pendaftaran peserta didik baru TA 2027/2028 dibuka',
      ringkasan: 'Berlaku sampai 30 Januari 2027. Pendaftaran dilakukan lewat aplikasi PPDB.',
      isi: 'Pendaftaran peserta didik baru Yayasan Pendidikan Bina Taruna Jaya untuk tahun ajaran 2027/2028 telah dibuka untuk seluruh jenjang: SD, SMP, MTs, SMA, SMK-TR, dan SMK-BM.\n\nCalon siswa dan orang tua dapat mengakses aplikasi PPDB melalui tautan di halaman utama atau menghubungi operator masing-masing jenjang melalui halaman Kontak.',
      penulis: 'Panitia PPDB Bina Taruna',
      waktu_baca: null,
      disematkan: true,
      berlaku_sampai: new Date('2027-01-30T00:00:00.000Z'),
      status: 'TERBIT',
      published_at: new Date('2026-11-02T02:00:00.000Z'),
      id_penulis_user: editorId,
    },
    {
      slug: 'jadwal-penilaian-akhir-semester-ganjil-2026',
      tipe: 'PENGUMUMAN',
      judul: 'Jadwal penilaian akhir semester ganjil',
      ringkasan: 'Berlaku untuk semua jenjang. Pembagian rapor 18 Desember 2026.',
      isi: 'Penilaian akhir semester ganjil akan dilaksanakan serentak sesuai jadwal masing-masing jenjang.\n\nKartu peserta ujian dapat dilihat setelah kewajiban administrasi terpenuhi melalui SIAKAD Bina Taruna.',
      penulis: 'Wakil Kepala Kurikulum',
      waktu_baca: null,
      disematkan: false,
      berlaku_sampai: new Date('2026-12-20T00:00:00.000Z'),
      status: 'TERBIT',
      published_at: new Date('2026-10-28T02:00:00.000Z'),
      id_penulis_user: editorId,
    },
    {
      slug: 'kunjungan-industri-siswa-smk-ke-pusat-pelatihan-kerja',
      tipe: 'BERITA',
      judul: 'Kunjungan industri siswa SMK ke pusat pelatihan kerja',
      ringkasan: 'Siswa kelas XI melihat langsung proses kerja dan berdiskusi dengan praktisi.',
      isi: 'Sebanyak satu rombongan belajar kelas XI mengikuti kegiatan kunjungan industri di perusahaan mitra dan pusat pelatihan kerja.\n\nMelalui kunjungan ini siswa memperoleh gambaran nyata standar keselamatan kerja, alur produksi, serta budaya kerja profesional sebelum menjalani praktik kerja lapangan.',
      penulis: 'Tim Humas Bina Taruna',
      waktu_baca: '3 menit baca',
      disematkan: false,
      berlaku_sampai: null,
      status: 'TERBIT',
      published_at: new Date('2026-09-30T02:00:00.000Z'),
      id_penulis_user: editorId,
    },
    {
      slug: 'pekan-literasi-seluruh-jenjang-membaca-bersama',
      tipe: 'BERITA',
      judul: 'Pekan literasi: seluruh jenjang membaca bersama selama sepuluh hari',
      ringkasan: 'Kegiatan diikuti siswa dari SD sampai SMA dengan buku pilihan masing-masing.',
      isi: 'Program Pekan Literasi kembali digelar selama sepuluh hari di awal jam pelajaran.\n\nSetiap kelas menyediakan sudut baca dan sesi berbagi ringkasan bacaan untuk melatih minat baca dan keberanian berbicara di depan teman.',
      penulis: 'Tim Perpustakaan & Literasi',
      waktu_baca: '4 menit baca',
      disematkan: false,
      berlaku_sampai: null,
      status: 'TERBIT',
      published_at: new Date('2026-09-18T02:00:00.000Z'),
      id_penulis_user: editorId,
    },
    {
      slug: 'cara-menemani-anak-belajar-di-rumah',
      tipe: 'ARTIKEL',
      judul: 'Cara menemani anak belajar di rumah tanpa memarahi',
      ringkasan: 'Tiga kebiasaan kecil yang membuat jam belajar di rumah lebih tenang bagi anak dan orang tua.',
      isi: 'Mendampingi anak belajar di rumah sering memicu rasa lelah, terutama saat orang tua baru pulang bekerja.\n\nMulailah dengan menentukan jam belajar yang konsisten, menyiapkan meja yang tenang tanpa distraksi layar, dan memberikan apresiasi atas usaha anak sebelum mengoreksi hasil jawabannya.',
      penulis: 'Tim Guru Bina Taruna',
      waktu_baca: '4 menit baca',
      disematkan: false,
      berlaku_sampai: null,
      status: 'TERBIT',
      published_at: new Date('2026-10-10T02:00:00.000Z'),
      id_penulis_user: editorId,
    },
  ];

  for (const pos of posList) {
    await prisma.pos.upsert({
      where: { slug: pos.slug },
      update: {},
      create: pos,
    });
  }

  const existingPrestasi = await prisma.prestasi.count();
  if (existingPrestasi === 0) {
    await prisma.prestasi.createMany({
      data: [
        {
          judul: 'Juara 1 Olimpiade Matematika tingkat nasional',
          nama_peraih: 'Nama Siswa Contoh',
          slug_jenjang: 'sma',
          kode_jenjang: 'SMA',
          tingkat: 'NASIONAL',
          tahun: 2026,
          tanggal: new Date('2026-10-14T00:00:00.000Z'),
          ringkasan: 'Tim melewati tiga babak seleksi dan membawa pulang medali emas.',
          status: 'TERBIT',
        },
        {
          judul: 'Juara 2 Lomba Pidato Bahasa Inggris',
          nama_peraih: 'Nama Siswa Contoh',
          slug_jenjang: 'smp',
          kode_jenjang: 'SMP',
          tingkat: 'PROVINSI',
          tahun: 2026,
          tanggal: new Date('2026-09-22T00:00:00.000Z'),
          ringkasan: 'Lomba diikuti peserta dari seluruh provinsi.',
          status: 'TERBIT',
        },
        {
          judul: 'Juara 2 Lomba Kompetensi Siswa bidang jaringan',
          nama_peraih: 'Nama Siswa Contoh',
          slug_jenjang: 'smk-tr',
          kode_jenjang: 'SMK-TR',
          tingkat: 'PROVINSI',
          tahun: 2026,
          tanggal: new Date('2026-08-19T00:00:00.000Z'),
          ringkasan: 'Peserta menyelesaikan konfigurasi jaringan dan pemecahan masalah.',
          status: 'TERBIT',
        },
        {
          judul: 'Juara harapan lomba pidato bahasa Arab',
          nama_peraih: 'Nama Siswa Contoh',
          slug_jenjang: 'mts',
          kode_jenjang: 'MTs',
          tingkat: 'KABUPATEN',
          tahun: 2025,
          tanggal: new Date('2025-11-12T00:00:00.000Z'),
          ringkasan: 'Mewakili madrasah pada kompetisi tingkat kabupaten.',
          status: 'TERBIT',
        },
      ],
    });
  }

  const existingFasilitas = await prisma.fasilitas.count();
  if (existingFasilitas === 0) {
    const allSlugs = ['sd', 'smp', 'mts', 'sma', 'smk-tr', 'smk-bm'];
    const fasilitasList = [
      { judul: 'Ruang Kelas', jenjang_slugs: allSlugs, urutan: 1 },
      { judul: 'Perpustakaan', jenjang_slugs: allSlugs, urutan: 2 },
      { judul: 'Laboratorium Komputer', jenjang_slugs: ['smp', 'mts', 'sma', 'smk-tr', 'smk-bm'], urutan: 3 },
      { judul: 'Laboratorium IPA', jenjang_slugs: ['smp', 'mts', 'sma'], urutan: 4 },
      { judul: 'Lapangan Olahraga', jenjang_slugs: allSlugs, urutan: 5 },
      { judul: 'Musala', jenjang_slugs: allSlugs, urutan: 6 },
      { judul: 'Ruang UKS', jenjang_slugs: allSlugs, urutan: 7 },
      { judul: 'Aula Serbaguna', jenjang_slugs: allSlugs, urutan: 8 },
      { judul: 'Bengkel Praktik', jenjang_slugs: ['smk-tr', 'smk-bm'], urutan: 9 },
      { judul: 'Taman Bermain', jenjang_slugs: ['sd'], urutan: 10 },
    ];
    await prisma.fasilitas.createMany({
      data: fasilitasList.map((f) => ({
        judul: f.judul,
        jenjang_slugs: f.jenjang_slugs,
        urutan: f.urutan,
        aktif: true,
      })),
    });
  }

  console.log('Seed CMS Bina Taruna selesai.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
