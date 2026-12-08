-- database/seeds/demo/10_yayasan.sql: mengaktifkan dan melengkapi profil unit DEMO, kalender akademik (R10),
-- papan pengumuman (R13), PPDB unit demo (S1), dan koleksi perpustakaan demo (S2) pada schema_yayasan.
-- Dijalankan SEKALI pada database yang sama (search_path bebas; semua tabel ditulis dengan nama schema lengkap). IDEMPOTEN.
-- Unit yang diisi ditentukan setting demo.jenjang (bawaan DEMO). Unit itu harus sudah diseed (sintetis/* dengan --jenjang demo).
--
--   PGOPTIONS="-c seed.lingkungan=uji -c demo.jenjang=DEMO" psql -v ON_ERROR_STOP=1 -f database/seeds/demo/10_yayasan.sql
--
-- Jalankan SESUDAH 05_akun_global.sql dan SEBELUM 40_layanan.sql supaya "nama_sekolah" pada surat memakai nama demo.

SELECT set_config('demo.jenjang', upper(coalesce(nullif(current_setting('demo.jenjang', true), ''), 'DEMO')), false);

DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Skenario demo hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM schema_yayasan.unit_jenjang WHERE kode_jenjang = current_setting('demo.jenjang')) THEN
    RAISE EXCEPTION 'Jenjang % tidak ada di unit_jenjang', current_setting('demo.jenjang');
  END IF;
END $$;

CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;

-- ═══ BLOK 1: profil unit DEMO (aktif) ═════════════════════════════════════════════════════════════════════════
-- DEMO terdaftar nonaktif oleh referensi (10_referensi_dasar.sql); di sini diaktifkan dan diberi NPSN, alamat, dan kepala sekolah
-- fiktif (NPSN berawalan 99, NIP berawalan 9999). atribut_spesifik tidak diubah.
DO $$ BEGIN
  UPDATE schema_yayasan.unit_jenjang
  SET nama_jenjang = 'Sekolah Demo SIAKAD', is_active = true, npsn = '99999999', alamat = 'Jl. Contoh No. 1, Medan (data fiktif untuk demo)',
      kepala_sekolah = 'Hendra Simanjuntak, M.Pd.', nip_kepala_sekolah = '9999000000000001'
  WHERE kode_jenjang = current_setting('demo.jenjang');
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 1 (profil unit) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 2: kalender akademik TA 2026/2027 ═════════════════════════════════════════════════════════════════════
-- Semua agenda memakai kode jenjang DEMO (bukan NULL = semua unit), supaya tidak muncul di kalender unit lain bila seed ini
-- dijalankan pada database yang juga berisi sekolah nyata.
DO $$
DECLARE v_admin uuid; v_j text := current_setting('demo.jenjang');
BEGIN
  SELECT coalesce(
    (SELECT id FROM schema_yayasan.users WHERE username = 'demo.superadmin' AND deleted_at IS NULL),
    (SELECT id FROM schema_yayasan.users WHERE username = 'superadmin' AND deleted_at IS NULL)
  ) INTO v_admin;

  INSERT INTO schema_yayasan.agenda_kalender (id, judul, deskripsi, jenis, tgl_mulai, tgl_selesai, kode_jenjang, tahun_ajaran, warna, dibuat_oleh)
  SELECT pg_temp.uid((CASE WHEN v_j = 'DEMO' THEN 'demo' ELSE lower(v_j) END) || ':kalender:' || v.no), v.judul, v.deskripsi, v.jenis, v.mulai, v.selesai,
         v_j, '2026/2027', v.warna, v_admin
  FROM (VALUES
    (1,  'Masa Pengenalan Lingkungan Sekolah', 'Orientasi siswa baru.',                              'KEGIATAN', DATE '2026-07-13', DATE '2026-07-15', false, 'green'),
    (2,  'Awal Semester Ganjil',               'Hari pertama pembelajaran efektif.',                 'AKADEMIK', DATE '2026-07-16', DATE '2026-07-16', false, 'blue'),
    (3,  'Hari Kemerdekaan RI',                'Upacara bendera dan lomba antar kelas.',             'LIBUR',    DATE '2026-08-17', DATE '2026-08-17', false, 'red'),
    (4,  'Penilaian Tengah Semester (PTS)',    'Ujian tengah semester ganjil.',                      'UJIAN',    DATE '2026-11-09', DATE '2026-11-20', false, 'amber'),
    (5,  'Hari Guru Nasional',                 'Upacara dan acara apresiasi guru.',                  'KEGIATAN', DATE '2026-11-25', DATE '2026-11-25', false, 'green'),
    (6,  'Kunjungan Edukasi Kelas XI',          'Kunjungan ke museum dan pusat sains.',               'KEGIATAN', DATE '2026-12-02', DATE '2026-12-02', true,  'green'),
    (7,  'Penilaian Akhir Semester (PAS)',     'Ujian akhir semester ganjil.',                       'UJIAN',    DATE '2026-12-07', DATE '2026-12-18', false, 'amber'),
    (8,  'Pembagian Rapor Semester Ganjil',    'Rapor dibagikan kepada orang tua/wali.',             'AKADEMIK', DATE '2026-12-19', DATE '2026-12-19', false, 'blue'),
    (9,  'Libur Semester Ganjil',              'Libur akhir semester dan Natal/Tahun Baru.',         'LIBUR',    DATE '2026-12-21', DATE '2027-01-03', false, 'red'),
    (10, 'Awal Semester Genap',                'Hari pertama pembelajaran semester genap.',          'AKADEMIK', DATE '2027-01-04', DATE '2027-01-04', false, 'blue'),
    (11, 'Pekan Projek Kokurikuler',           'Presentasi projek kokurikuler semester genap.',      'KEGIATAN', DATE '2027-02-01', DATE '2027-02-05', true,  'green'),
    (12, 'Ujian Praktik Kelas XII',           'Ujian praktik mata pelajaran pilihan.',               'UJIAN',    DATE '2027-04-12', DATE '2027-04-16', true,  'amber'),
    (13, 'Penilaian Akhir Tahun (PAT)',        'Ujian akhir tahun ajaran.',                          'UJIAN',    DATE '2027-06-07', DATE '2027-06-18', false, 'amber'),
    (14, 'Pembagian Rapor Semester Genap',     'Penentuan kenaikan kelas.',                          'AKADEMIK', DATE '2027-06-19', DATE '2027-06-19', false, 'blue')
  ) AS v(no, judul, deskripsi, jenis, mulai, selesai, khusus, warna)
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 2 (kalender) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 3: papan pengumuman ═══════════════════════════════════════════════════════════════════════════════════
-- Berbagai kategori dan sasaran (SEMUA, GURU, SISWA, ORANG_TUA), satu disematkan, satu untuk rombel tertentu, satu DRAFT, satu ARSIP.
DO $$
DECLARE v_admin uuid; v_j text := current_setting('demo.jenjang'); v_rombel uuid;
BEGIN
  SELECT coalesce(
    (SELECT id FROM schema_yayasan.users WHERE username = 'demo.superadmin' AND deleted_at IS NULL),
    (SELECT id FROM schema_yayasan.users WHERE username = 'superadmin' AND deleted_at IS NULL)
  ) INTO v_admin;
  EXECUTE format('SELECT r.id FROM %I.rombel r JOIN %I.semester s ON s.id = r.id_semester AND s.is_active ORDER BY r.nama_rombel LIMIT 1',
                 'schema_' || lower(v_j), 'schema_' || lower(v_j)) INTO v_rombel;

  INSERT INTO schema_yayasan.pengumuman (id, judul, isi, kategori, target_peran, kode_jenjang, id_rombel, disematkan, status,
                                         dipublikasikan_pada, kedaluwarsa_pada, dibuat_oleh)
  SELECT pg_temp.uid((CASE WHEN v_j = 'DEMO' THEN 'demo' ELSE lower(v_j) END) || ':pengumuman:' || v.no), v.judul, v.isi, v.kategori, v.target, v_j, v.rombel, v.sematkan, v.status,
         CASE WHEN v.status = 'DRAFT' THEN NULL ELSE now() - (v.hari || ' days')::interval END,
         CASE WHEN v.status = 'ARSIP' THEN now() - interval '2 days' END, v_admin
  FROM (VALUES
    (1, 'Selamat Datang di SIAKAD Bina Taruna',
        'Mulai semester ini absensi, nilai, rapor, SPP, dan jadwal dikelola di satu aplikasi. Panduan singkat tersedia di menu Profil.',
        'UMUM', 'SEMUA', NULL::text, NULL::uuid, true, 'TERBIT', 3),
    (2, 'Batas Akhir Input Nilai SAS: 18 Desember 2026',
        'Bapak/Ibu guru mohon melengkapi nilai Sumatif Akhir Semester paling lambat 18 Desember 2026 agar rapor dapat diproses.',
        'AKADEMIK', 'GURU', NULL, NULL, false, 'TERBIT', 2),
    (3, 'Jadwal Penilaian Akhir Semester',
        'Jadwal PAS 7-18 Desember 2026 dapat dilihat pada menu Jadwal dan Kartu Ujian. Pastikan SPP sudah lunas agar kartu ujian dapat dicetak.',
        'AKADEMIK', 'SISWA', NULL, NULL, false, 'TERBIT', 2),
    (4, 'Pembayaran SPP Bulan November',
        'Pembayaran SPP bulan November dibuka sampai 10 Desember 2026 di kasir sekolah. Hubungi tata usaha untuk keringanan.',
        'KEUANGAN', 'ORANG_TUA', NULL, NULL, false, 'TERBIT', 1),
    (5, 'Kunjungan Edukasi Kelas XI, 2 Desember',
        'Siswa kelas XI berkumpul di halaman sekolah pukul 07.00 membawa seragam olahraga dan kartu pelajar.',
        'KEGIATAN', 'SISWA', v_j, NULL, false, 'TERBIT', 1),
    (6, 'Rapat Dewan Guru Persiapan Pembagian Rapor',
        'Rapat dewan guru Jumat pukul 13.00 di Aula. Wali kelas membawa catatan rapor yang sudah diajukan.',
        'PENTING', 'GURU', v_j, NULL, true, 'TERBIT', 0),
    (7, 'Pengumpulan Laporan Projek Sekolah Hijau',
        'Laporan kelompok dikumpulkan kepada wali kelas paling lambat hari Jumat. Format ada di grup kelas.',
        'AKADEMIK', 'SISWA', v_j, v_rombel, false, 'TERBIT', 1),
    (8, 'Draf: Pengumuman Libur Semester',
        'Libur semester ganjil 21 Desember 2026 sampai 3 Januari 2027. (Belum diterbitkan, menunggu persetujuan kepala sekolah.)',
        'UMUM', 'SEMUA', NULL, NULL, false, 'DRAFT', 0),
    (9, 'Pendaftaran Ekstrakurikuler Semester Ganjil',
        'Pendaftaran ekstrakurikuler telah ditutup. Daftar peserta dapat dilihat pada papan informasi.',
        'KEGIATAN', 'SISWA', NULL, NULL, false, 'ARSIP', 40)
  ) AS v(no, judul, isi, kategori, target, jenjang, rombel, sematkan, status, hari)
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 3 (pengumuman) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 4: PPDB unit demo ═════════════════════════════════════════════════════════════════════════════════════
-- Seed PPDB bawaan (sintetis/87) hanya untuk enam unit nyata. Di sini satu periode DIBUKA TA 2027/2028 untuk unit demo dan empat
-- pendaftar fiktif (DAFTAR, VERIFIKASI, DITERIMA, DITOLAK), dua di antaranya sudah punya hasil seleksi. NISN berawalan 9987 dan
-- NIK kosong (bebas data asli).
DO $$
DECLARE
  v_j text := current_setting('demo.jenjang');
  v_uj uuid; v_per uuid := pg_temp.uid('demo:ppdb:periode'); v_admin uuid;
BEGIN
  SELECT id INTO v_uj FROM schema_yayasan.unit_jenjang WHERE kode_jenjang = v_j;
  SELECT id INTO v_admin FROM schema_yayasan.users WHERE username = lower(v_j) || '.admin' AND deleted_at IS NULL;

  INSERT INTO schema_yayasan.ppdb_periode (id, id_unit_jenjang, tahun_ajaran, nama_periode, tgl_buka, tgl_tutup, kuota, status, persyaratan)
  VALUES (v_per, v_uj, '2027/2028', 'PPDB Sekolah Demo Gelombang 1 TA 2027/2028', DATE '2026-11-01', DATE '2027-06-30', 90, 'DIBUKA',
          '[{"jenis_berkas":"KK","nama":"Kartu Keluarga","wajib":true},{"jenis_berkas":"AKTA_LAHIR","nama":"Akta Kelahiran","wajib":true},{"jenis_berkas":"PAS_FOTO","nama":"Pas Foto 3x4","wajib":true},{"jenis_berkas":"IJAZAH_SKL","nama":"Ijazah atau SKL SMP/MTs","wajib":true}]'::jsonb)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO schema_yayasan.ppdb_pendaftar (
    id, id_ppdb_periode, no_pendaftaran, nama_lengkap, nisn, tempat_lahir, tanggal_lahir, jenis_kelamin, agama,
    alamat, no_hp_ortu, nama_ayah, nama_ibu, pekerjaan_ayah, pekerjaan_ibu, asal_sekolah, status_pendaftaran, data_tambahan)
  SELECT pg_temp.uid('demo:ppdb:pendaftar:' || d.no), v_per, 'PPDB-2728-DEMO-' || lpad(d.no::text, 5, '0'), d.nama, d.nisn, d.tempat,
         d.lahir, d.jk, d.agama, d.alamat, d.hp, d.ayah, d.ibu, d.kerja_ayah, d.kerja_ibu, d.asal, d.status, '{}'::jsonb
  FROM (VALUES
    (1, 'Aldo Ferdian',     '9987000001', 'MEDAN',   DATE '2011-02-11', 'L', 'ISLAM',   'Jl. Contoh Raya No. 12, Medan', '081299870001', 'Ferdian Syah',   'Rina Marlina',  'Karyawan Swasta', 'Ibu Rumah Tangga', 'SMPN 5 Contoh',      'DAFTAR'),
    (2, 'Maya Anggraeni',   '9987000002', 'BINJAI',  DATE '2011-06-23', 'P', 'ISLAM',   'Jl. Contoh Indah No. 7, Medan', '081299870002', 'Bambang S.',     'Dewi Sartika',  'Wiraswasta',      'Guru',             'SMP Nusantara',      'VERIFIKASI'),
    (3, 'Christian Manurung', '9987000003', 'MEDAN', DATE '2011-04-02', 'L', 'KRISTEN', 'Jl. Contoh Baru No. 3, Medan', '081299870003', 'Ronald Manurung', 'Lastri Silalahi', 'PNS',             'Perawat',          'SMP Swasta Harapan', 'DITERIMA'),
    (4, 'Rania Salsabila',  '9987000004', 'MEDAN',   DATE '2011-09-17', 'P', 'ISLAM',   'Jl. Contoh Asri No. 21, Medan', '081299870004', 'Hendri Gunawan', 'Siska Rahayu',  'Pedagang',        'Ibu Rumah Tangga', 'SMPN 9 Contoh',      'DITOLAK')
  ) AS d(no, nama, nisn, tempat, lahir, jk, agama, alamat, hp, ayah, ibu, kerja_ayah, kerja_ibu, asal, status)
  WHERE v_uj IS NOT NULL
  ON CONFLICT (no_pendaftaran) DO NOTHING;

  INSERT INTO schema_yayasan.ppdb_seleksi (id, id_ppdb_pendaftar, nilai_seleksi, hasil, catatan, id_penilai)
  SELECT pg_temp.uid('demo:ppdb:seleksi:' || s.no), pg_temp.uid('demo:ppdb:pendaftar:' || s.no), s.nilai, s.hasil, s.catatan, v_admin
  FROM (VALUES (3, 91.00::numeric, 'DITERIMA', 'Lulus seleksi berkas dan tes penempatan'),
               (4, 58.50::numeric, 'DITOLAK',  'Nilai seleksi belum memenuhi batas kelulusan')) AS s(no, nilai, hasil, catatan)
  WHERE EXISTS (SELECT 1 FROM schema_yayasan.ppdb_pendaftar p WHERE p.id = pg_temp.uid('demo:ppdb:pendaftar:' || s.no))
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 4 (PPDB demo) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

-- ═══ BLOK 5: perpustakaan yayasan untuk unit demo (`demo.pustakawan`) ═══════════════════════════════════════════
-- Koleksi katalog dan eksemplar khusus demo (`DEMO-0001-01` s.d. `DEMO-0012-03`) agar tidak bentrok dengan `PERPUS-*`
-- dari sintetis/86, lengkap dengan 4 transaksi peminjaman pengguna `demo.*` (1 terlambat, 1 aktif, 2 kembali).
DO $$
DECLARE
  v_j text := current_setting('demo.jenjang');
  v_uj uuid;
  v_pustakawan uuid;
BEGIN
  SELECT id INTO v_uj FROM schema_yayasan.unit_jenjang WHERE kode_jenjang = v_j;
  SELECT id INTO v_pustakawan FROM schema_yayasan.users WHERE username = 'demo.pustakawan' AND deleted_at IS NULL;

  INSERT INTO schema_yayasan.buku (id, id_kategori, isbn, judul, pengarang, penerbit, tahun_terbit, lokasi_rak)
  SELECT pg_temp.uid('demo:perpus:buku:' || b.kode_buku), k.id, b.isbn, b.judul, b.pengarang, b.penerbit, b.tahun_terbit, b.lokasi_rak
  FROM (VALUES
    ('0001', '000', '978-602-9910-01-8', 'Dasar Informatika dan Literasi Digital',          'Prof. Dr. Hendryanto',   'Pustaka Bina Taruna',   2025, 'RAK-D1'),
    ('0002', '100', '978-602-9910-02-5', 'Pendidikan Karakter dan Etika Pelajar',           'Dr. Siska Amelia',       'Pustaka Bina Taruna',   2024, 'RAK-D2'),
    ('0003', '200', '978-602-9910-03-2', 'Pendidikan Agama dan Budi Pekerti',               'Drs. Ahmad Zaki',        'Cahaya Ilmu Nusantara', 2024, 'RAK-D3'),
    ('0004', '300', '978-602-9910-04-9', 'Pendidikan Pancasila untuk SMA/MA',               'Dr. Kartini Lestari',    'Pustaka Bina Taruna',   2025, 'RAK-D4'),
    ('0005', '400', '978-602-9910-05-6', 'Kamus Praktis Bahasa Indonesia dan Inggris',      'Tim Bahasa Nusantara',   'Cahaya Ilmu Nusantara', 2023, 'RAK-D5'),
    ('0006', '500', '978-602-9910-06-3', 'Matematika Terapan Tingkat Lanjut',               'Dr. Teguh Prakasa',      'Pustaka Bina Taruna',   2025, 'RAK-D6'),
    ('0007', '500', '978-602-9910-07-0', 'Fisika dan Kimia Terpadu SMA',                    'Dr. Nadia Kusumawati',   'Cahaya Ilmu Nusantara', 2024, 'RAK-D7'),
    ('0008', '600', '978-602-9910-08-7', 'Pengantar Rekayasa Perangkat Lunak',              'Ir. Wahyu Nugroho',      'Lentera Vokasi',        2025, 'RAK-D8'),
    ('0009', '600', '978-602-9910-09-4', 'Ekonomi Mikro dan Kewirausahaan Pelajar',         'Dr. Desi Anggraini',     'Lentera Vokasi',        2025, 'RAK-D9'),
    ('0010', '700', '978-602-9910-10-0', 'Seni Budaya Nusantara dan Pendidikan Jasmani',    'Drs. Bambang Sutrisno',  'Pustaka Bina Taruna',   2023, 'RAK-D10'),
    ('0011', '800', '978-602-9910-11-7', 'Antologi Sastra Remaja Sumatera Utara',           'Ratih Purnamasari',      'Cahaya Ilmu Nusantara', 2024, 'RAK-D11'),
    ('0012', '900', '978-602-9910-12-4', 'Atlas Geografi dan Sejarah Perjuangan Indonesia', 'Dr. Arif Budiman',       'Pustaka Bina Taruna',   2024, 'RAK-D12')
  ) AS b(kode_buku, kode_kategori, isbn, judul, pengarang, penerbit, tahun_terbit, lokasi_rak)
  JOIN schema_yayasan.kategori_buku k ON k.kode_kategori = b.kode_kategori
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO schema_yayasan.eksemplar_buku (id, id_buku, kode_eksemplar, kondisi, status)
  SELECT pg_temp.uid('demo:perpus:eksemplar:DEMO-' || b.kode_buku || '-' || lpad(n::text, 2, '0')),
         pg_temp.uid('demo:perpus:buku:' || b.kode_buku),
         'DEMO-' || b.kode_buku || '-' || lpad(n::text, 2, '0'),
         CASE WHEN b.kode_buku = '0010' AND n = 3 THEN 'RUSAK_BERAT'
              WHEN b.kode_buku IN ('0005', '0011') AND n = 2 THEN 'RUSAK_RINGAN'
              ELSE 'BAIK' END,
         CASE WHEN b.kode_buku = '0010' AND n = 3 THEN 'RUSAK' ELSE 'TERSEDIA' END
  FROM (VALUES ('0001'), ('0002'), ('0003'), ('0004'), ('0005'), ('0006'),
               ('0007'), ('0008'), ('0009'), ('0010'), ('0011'), ('0012')) AS b(kode_buku)
  CROSS JOIN generate_series(1, 3) AS n
  WHERE EXISTS (SELECT 1 FROM schema_yayasan.buku bk WHERE bk.id = pg_temp.uid('demo:perpus:buku:' || b.kode_buku))
  ON CONFLICT (kode_eksemplar) DO NOTHING;

  INSERT INTO schema_yayasan.peminjaman (
    id, id_peminjam, id_unit_jenjang, id_eksemplar, id_petugas_pinjam, id_petugas_kembali,
    tgl_pinjam, tgl_wajib_kembali, tgl_kembali, status_peminjaman, denda, catatan
  )
  SELECT pg_temp.uid('demo:perpus:peminjaman:' || t.kode_trx),
         u.id, v_uj, e.id, v_pustakawan,
         CASE WHEN t.tgl_kembali IS NOT NULL THEN v_pustakawan ELSE NULL END,
         t.tgl_pinjam, t.tgl_wajib_kembali, t.tgl_kembali, t.status_peminjaman, t.denda, t.catatan
  FROM (VALUES
    ('TRX-D01', lower(v_j) || '.s0013',   'DEMO-0003-03', DATE '2026-11-10', DATE '2026-11-17', NULL::date,        'DIPINJAM',     0.00::numeric,    'Melewati batas kembali untuk uji denda dan blokir bebas pustaka'),
    ('TRX-D02', lower(v_j) || '.guru004', 'DEMO-0007-03', DATE '2026-11-26', DATE '2026-12-03', NULL::date,        'DIPINJAM',     0.00::numeric,    'Pinjaman bahan ajar guru Matematika'),
    ('TRX-D03', lower(v_j) || '.s0025',   'DEMO-0006-02', DATE '2026-11-02', DATE '2026-11-09', DATE '2026-11-08', 'DIKEMBALIKAN', 0.00::numeric,    'Dikembalikan tepat waktu dalam kondisi baik'),
    ('TRX-D04', lower(v_j) || '.s0049',   'DEMO-0004-02', DATE '2026-10-20', DATE '2026-10-27', DATE '2026-10-30', 'DIKEMBALIKAN', 3000.00::numeric, 'Terlambat 3 hari, denda telah dilunasi')
  ) AS t(kode_trx, username, kode_eksemplar, tgl_pinjam, tgl_wajib_kembali, tgl_kembali, status_peminjaman, denda, catatan)
  JOIN schema_yayasan.users u ON u.username = t.username AND u.deleted_at IS NULL
  JOIN schema_yayasan.eksemplar_buku e ON e.kode_eksemplar = t.kode_eksemplar
  WHERE v_uj IS NOT NULL
    AND (t.tgl_kembali IS NOT NULL OR NOT EXISTS (SELECT 1 FROM schema_yayasan.peminjaman px WHERE px.id_eksemplar = e.id AND px.tgl_kembali IS NULL))
  ON CONFLICT (id) DO NOTHING;

  UPDATE schema_yayasan.eksemplar_buku e
  SET status = 'DIPINJAM', updated_at = now()
  WHERE e.kode_eksemplar LIKE 'DEMO-%' AND e.status = 'TERSEDIA'
    AND EXISTS (SELECT 1 FROM schema_yayasan.peminjaman p WHERE p.id_eksemplar = e.id AND p.status_peminjaman = 'DIPINJAM');
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'BLOK 5 (perpustakaan demo) gagal: % [%]', SQLERRM, SQLSTATE;
END $$;

DO $$ BEGIN
  RAISE NOTICE 'Yayasan: unit % = "%", % agenda kalender, % pengumuman, % buku perpustakaan',
    current_setting('demo.jenjang'),
    (SELECT nama_jenjang FROM schema_yayasan.unit_jenjang WHERE kode_jenjang = current_setting('demo.jenjang')),
    (SELECT count(*) FROM schema_yayasan.agenda_kalender), (SELECT count(*) FROM schema_yayasan.pengumuman),
    (SELECT count(*) FROM schema_yayasan.buku);
END $$;
