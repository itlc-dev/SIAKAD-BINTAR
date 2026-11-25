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

  for (const u of users) {
    const hash = await bcrypt.hash(u.password, 10);
    await prisma.cmsUser.upsert({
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
      sejarah: [],
      sejarah_foto_url: 'assets/foto-sekolah.jpeg',
      faq: [],
      email: '',
      nomor_admin: '',
      alamat: '',
      jam_layanan: '',
      peta_embed_url: 'https://maps.app.goo.gl/e5EGvTbeK5DwYzcR6',
      tampil_ppdb: true,
      ppdb_teks_bilah: 'Pendaftaran peserta didik baru telah dibuka.',
      ppdb_judul_cta: 'Pendaftaran peserta didik baru sudah dibuka',
      ppdb_deskripsi_cta: 'Pendaftaran untuk jenjang SD sampai SMK dilakukan lewat aplikasi PPDB.',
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
      hero_foto_url: null,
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
      brosur_nama: null,
      brosur_ukuran: null,
      operator_nama: '',
      operator_wa: '',
      operator_email: '',
      urutan: 1,
    },
    {
      slug: 'smp',
      kode: 'SMP',
      tema_jenjang: 'SMP',
      nama: 'Sekolah Menengah Pertama',
      judul: 'Sekolah Menengah Pertama Bina Taruna',
      ringkas: 'Menguatkan kemampuan akademik dan membantu siswa mengenali minat dan bakat.',
      hero_foto_url: null,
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
      brosur_nama: null,
      brosur_ukuran: null,
      operator_nama: '',
      operator_wa: '',
      operator_email: '',
      urutan: 2,
    },
    {
      slug: 'mts',
      kode: 'MTs',
      tema_jenjang: 'MTS',
      nama: 'Madrasah Tsanawiyah',
      judul: 'Madrasah Tsanawiyah Bina Taruna',
      ringkas: 'Memadukan pelajaran umum dan pendidikan agama agar siswa kuat ilmu dan akhlak.',
      hero_foto_url: null,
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
      brosur_nama: null,
      brosur_ukuran: null,
      operator_nama: '',
      operator_wa: '',
      operator_email: '',
      urutan: 3,
    },
    {
      slug: 'sma',
      kode: 'SMA',
      tema_jenjang: 'SMA',
      nama: 'Sekolah Menengah Atas',
      judul: 'Sekolah Menengah Atas Bina Taruna',
      ringkas: 'Mempersiapkan siswa menuju perguruan tinggi dan dunia kerja.',
      hero_foto_url: null,
      tujuan:
        'SMA Bina Taruna menyiapkan siswa melanjutkan ke perguruan tinggi maupun dunia kerja. Siswa memilih peminatan sesuai minat dan dibimbing sejak kelas awal dalam merencanakan langkah setelah lulus.',
      butir_tujuan: [
        'Memilih peminatan sesuai minat.',
        'Terbiasa menulis, meneliti, dan mempresentasikan gagasan.',
        'Mendapat bimbingan memilih jurusan kuliah.',
        'Aktif berorganisasi.',
      ],
      peminatan: [],
      galeri: [],
      brosur_nama: null,
      brosur_ukuran: null,
      operator_nama: '',
      operator_wa: '',
      operator_email: '',
      urutan: 4,
    },
    {
      slug: 'smk-tr',
      kode: 'SMK-TR',
      tema_jenjang: 'SMKTR',
      nama: 'Sekolah Menengah Kejuruan',
      judul: 'SMK-TR Bina Taruna',
      ringkas: 'Membekali siswa dengan keterampilan teknis lewat praktik dan magang.',
      hero_foto_url: null,
      tujuan:
        'SMK-TR Bina Taruna membekali siswa dengan keterampilan teknis yang dipelajari lewat praktik di bengkel dan laboratorium, dilanjutkan dengan praktik kerja di dunia usaha.',
      butir_tujuan: [
        'Menguasai keterampilan sesuai kompetensi keahlian.',
        'Menjalani praktik kerja lapangan.',
        'Mengikuti uji kompetensi keahlian.',
        'Siap bekerja, berwirausaha, atau kuliah.',
      ],
      peminatan: [],
      galeri: [],
      brosur_nama: null,
      brosur_ukuran: null,
      operator_nama: '',
      operator_wa: '',
      operator_email: '',
      urutan: 5,
    },
    {
      slug: 'smk-bm',
      kode: 'SMK-BM',
      tema_jenjang: 'SMKBM',
      nama: 'Sekolah Menengah Kejuruan',
      judul: 'SMK-BM Bina Taruna',
      ringkas: 'Membekali siswa dengan keterampilan usaha dan pengelolaan lewat praktik dan magang.',
      hero_foto_url: null,
      tujuan:
        'SMK-BM Bina Taruna membekali siswa dengan keterampilan usaha dan pengelolaan yang dipelajari lewat praktik, dilanjutkan dengan praktik kerja di dunia usaha.',
      butir_tujuan: [
        'Menguasai keterampilan sesuai kompetensi keahlian.',
        'Menjalani praktik kerja lapangan.',
        'Mengikuti uji kompetensi keahlian.',
        'Siap bekerja, berwirausaha, atau kuliah.',
      ],
      peminatan: [],
      galeri: [],
      brosur_nama: null,
      brosur_ukuran: null,
      operator_nama: '',
      operator_wa: '',
      operator_email: '',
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

  // Konten pos, prestasi, dan fasilitas tidak diisi data dummy agar siap diisi langsung melalui CMS.
  console.log('Seed CMS Bina Taruna selesai (tanpa data dummy konten).');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
