-- database/seeds/sintetis/87_ppdb.sql (Gelombang 3 S1 / F3-05, Bayu).
-- Dijalankan SEKALI pada schema_yayasan SETELAH seed jenjang & 86_perpustakaan.sql, SEBELUM 90_aktivasi_demo.sql. IDEMPOTEN.
-- Isi (khusus dev/uji, 100% deterministik & fiktif, tanpa NIK asli):
--   1. 8 periode PPDB: 6 periode `DIBUKA` TA 2027/2028 (SD, SMP, MTS, SMA, SMKTR, SMKBM) agar `GET /ppdb/periode`
--      langsung menampilkan semua 6 unit jenjang, ditambah 1 periode `DRAFT` (SMKBM Gelombang 2) dan 1 `SELESAI` (SMP 2026/2027).
--   2. 24 pendaftar sintetis (4 per jenjang: `DAFTAR`, `VERIFIKASI`, `DITERIMA`, dan `DITOLAK`/`MUNDUR`), lengkap
--      NISN sintetis awalan `998` (nol bentrok dengan siswa seed `991..996`), sehingga pendaftar `DITERIMA` di tiap unit
--      (termasuk `SMKTR` & `SMKBM`) langsung siap diuji finalisasi lewat `sp_finalisasi_ppdb`.
--   3. 12 catatan seleksi (`DITERIMA`, `DITOLAK`, `CADANGAN`) pada `ppdb_seleksi`.
--   4. Sequence `seq_ppdb_pendaftaran` dimajukan minimal ke 100 agar pendaftaran publik baru (`POST /ppdb/daftar`)
--      dimulai dari urutan `00101` dan tidak bentrok dengan nomor pendaftaran seed (`00001`–`00004`).
-- DILARANG dipakai di produksi: berkas ini menolak jalan tanpa seed.lingkungan = dev atau uji.
DO $$ BEGIN
  IF coalesce(current_setting('seed.lingkungan', true), '') NOT IN ('dev', 'uji') THEN
    RAISE EXCEPTION 'Seed sintetis hanya boleh dijalankan dengan seed.lingkungan = dev atau uji';
  END IF;
END $$;

-- UUID deterministik yang sah menurut RFC 4122 (bit versi 4 dan varian 8): lolos @IsUUID() dan ParseUUIDPipe di API.
CREATE FUNCTION pg_temp.uid(kunci text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT overlay(overlay(md5(kunci) placing '4' from 13) placing '8' from 17)::uuid $$;

-- ─── 1. Periode PPDB (6 DIBUKA TA 2027/2028 + 1 DRAFT + 1 SELESAI) ────────────────────────────────────────────
INSERT INTO schema_yayasan.ppdb_periode (
  id, id_unit_jenjang, tahun_ajaran, nama_periode, tgl_buka, tgl_tutup, kuota, status, persyaratan
)
SELECT
  pg_temp.uid('siakad-sintetis:ppdb:periode:' || p.kunci),
  uj.id,
  p.tahun_ajaran,
  p.nama_periode,
  p.tgl_buka,
  p.tgl_tutup,
  p.kuota,
  p.status,
  p.persyaratan::jsonb
FROM (VALUES
  ('2728:SD:G1',    'SD',    '2027/2028', 'PPDB SD Gelombang 1 TA 2027/2028',    DATE '2026-11-01', DATE '2027-06-30', 60, 'DIBUKA',
   '[{"jenis_berkas":"KK","nama":"Kartu Keluarga","wajib":true},{"jenis_berkas":"AKTA_LAHIR","nama":"Akta Kelahiran","wajib":true},{"jenis_berkas":"PAS_FOTO","nama":"Pas Foto 3x4","wajib":true}]'),
  ('2728:SMP:G1',   'SMP',   '2027/2028', 'PPDB SMP Gelombang 1 TA 2027/2028',   DATE '2026-11-01', DATE '2027-06-30', 90, 'DIBUKA',
   '[{"jenis_berkas":"KK","nama":"Kartu Keluarga","wajib":true},{"jenis_berkas":"AKTA_LAHIR","nama":"Akta Kelahiran","wajib":true},{"jenis_berkas":"PAS_FOTO","nama":"Pas Foto 3x4","wajib":true},{"jenis_berkas":"IJAZAH_SKL","nama":"Ijazah atau SKL SD/MI","wajib":true},{"jenis_berkas":"RAPOR_TERAKHIR","nama":"Rapor Kelas 6","wajib":false}]'),
  ('2728:MTS:G1',   'MTS',   '2027/2028', 'PPDB MTs Gelombang 1 TA 2027/2028',   DATE '2026-11-01', DATE '2027-06-30', 60, 'DIBUKA',
   '[{"jenis_berkas":"KK","nama":"Kartu Keluarga","wajib":true},{"jenis_berkas":"AKTA_LAHIR","nama":"Akta Kelahiran","wajib":true},{"jenis_berkas":"PAS_FOTO","nama":"Pas Foto 3x4","wajib":true},{"jenis_berkas":"IJAZAH_SKL","nama":"Ijazah atau SKL SD/MI","wajib":true},{"jenis_berkas":"RAPOR_TERAKHIR","nama":"Rapor Kelas 6","wajib":false}]'),
  ('2728:SMA:G1',   'SMA',   '2027/2028', 'PPDB SMA Gelombang 1 TA 2027/2028',   DATE '2026-11-01', DATE '2027-06-30', 90, 'DIBUKA',
   '[{"jenis_berkas":"KK","nama":"Kartu Keluarga","wajib":true},{"jenis_berkas":"AKTA_LAHIR","nama":"Akta Kelahiran","wajib":true},{"jenis_berkas":"PAS_FOTO","nama":"Pas Foto 3x4","wajib":true},{"jenis_berkas":"IJAZAH_SKL","nama":"Ijazah atau SKL SMP/MTs","wajib":true},{"jenis_berkas":"RAPOR_TERAKHIR","nama":"Rapor Semester 1-5","wajib":false}]'),
  ('2728:SMKTR:G1', 'SMKTR', '2027/2028', 'PPDB SMK TR Gelombang 1 TA 2027/2028', DATE '2026-11-01', DATE '2027-06-30', 90, 'DIBUKA',
   '[{"jenis_berkas":"KK","nama":"Kartu Keluarga","wajib":true},{"jenis_berkas":"AKTA_LAHIR","nama":"Akta Kelahiran","wajib":true},{"jenis_berkas":"PAS_FOTO","nama":"Pas Foto 3x4","wajib":true},{"jenis_berkas":"IJAZAH_SKL","nama":"Ijazah atau SKL SMP/MTs","wajib":true},{"jenis_berkas":"RAPOR_TERAKHIR","nama":"Rapor Semester 1-5","wajib":false}]'),
  ('2728:SMKBM:G1', 'SMKBM', '2027/2028', 'PPDB SMK BM Gelombang 1 TA 2027/2028', DATE '2026-11-01', DATE '2027-06-30', 90, 'DIBUKA',
   '[{"jenis_berkas":"KK","nama":"Kartu Keluarga","wajib":true},{"jenis_berkas":"AKTA_LAHIR","nama":"Akta Kelahiran","wajib":true},{"jenis_berkas":"PAS_FOTO","nama":"Pas Foto 3x4","wajib":true},{"jenis_berkas":"IJAZAH_SKL","nama":"Ijazah atau SKL SMP/MTs","wajib":true},{"jenis_berkas":"RAPOR_TERAKHIR","nama":"Rapor Semester 1-5","wajib":false}]'),
  ('2728:SMKBM:G2', 'SMKBM', '2027/2028', 'PPDB SMK BM Gelombang 2 TA 2027/2028', DATE '2027-07-01', DATE '2027-07-31', 40, 'DRAFT',
   '[{"jenis_berkas":"KK","nama":"Kartu Keluarga","wajib":true},{"jenis_berkas":"AKTA_LAHIR","nama":"Akta Kelahiran","wajib":true},{"jenis_berkas":"PAS_FOTO","nama":"Pas Foto 3x4","wajib":true},{"jenis_berkas":"IJAZAH_SKL","nama":"Ijazah atau SKL SMP/MTs","wajib":true}]'),
  ('2627:SMP:G1',   'SMP',   '2026/2027', 'PPDB SMP TA 2026/2027 (Arsip)',       DATE '2026-01-10', DATE '2026-06-20', 90, 'SELESAI',
   '[{"jenis_berkas":"KK","nama":"Kartu Keluarga","wajib":true},{"jenis_berkas":"AKTA_LAHIR","nama":"Akta Kelahiran","wajib":true},{"jenis_berkas":"IJAZAH_SKL","nama":"Ijazah atau SKL SD/MI","wajib":true}]')
) AS p(kunci, kode_jenjang, tahun_ajaran, nama_periode, tgl_buka, tgl_tutup, kuota, status, persyaratan)
JOIN schema_yayasan.unit_jenjang uj ON uj.kode_jenjang = p.kode_jenjang
ON CONFLICT (id) DO NOTHING;

-- ─── 2. Pendaftar sintetis (24 calon siswa: 4 per jenjang lintas SD–SMKBM) ────────────────────────────────────
-- nik_enc & nik_hash sengaja NULL (memenuhi ck_ppdb_pendaftar_nik_pasangan, bebas NIK asli).
INSERT INTO schema_yayasan.ppdb_pendaftar (
  id, id_ppdb_periode, no_pendaftaran, nama_lengkap, nisn, tempat_lahir, tanggal_lahir, jenis_kelamin, agama,
  alamat, no_hp_ortu, nama_ayah, nama_ibu, pekerjaan_ayah, pekerjaan_ibu, asal_sekolah, status_pendaftaran, data_tambahan
)
SELECT
  pg_temp.uid('siakad-sintetis:ppdb:pendaftar:' || d.no_pendaftaran),
  pg_temp.uid('siakad-sintetis:ppdb:periode:2728:' || d.kode_jenjang || ':G1'),
  d.no_pendaftaran,
  d.nama_lengkap,
  d.nisn,
  d.tempat_lahir,
  d.tanggal_lahir,
  d.jk,
  d.agama,
  d.alamat,
  d.no_hp_ortu,
  d.nama_ayah,
  d.nama_ibu,
  d.pekerjaan_ayah,
  d.pekerjaan_ibu,
  d.asal_sekolah,
  d.status_pendaftaran,
  d.data_tambahan::jsonb
FROM (VALUES
  -- SD (calon kelas 1, lahir 2020)
  ('SD',    'PPDB-2728-SD-00001',    'Arka Pratama',       '9981000001', 'MEDAN',        DATE '2020-03-14', 'L', 'ISLAM',   'Jl. Marelan Raya No. 11, Medan',      '081299810001', 'Dedi Pratama',      'Lestari Wulandari', 'Karyawan Swasta', 'Ibu Rumah Tangga', 'TK Harapan Bangsa',       'DAFTAR',     '{}'),
  ('SD',    'PPDB-2728-SD-00002',    'Nayla Putri',        '9981000002', 'MEDAN',        DATE '2020-05-21', 'P', 'ISLAM',   'Jl. Pasar III Marelan No. 24, Medan', '081299810002', 'Rahmat Hidayat',    'Dewi Kartika',      'Wiraswasta',      'Guru Honorer',     'TK Tunas Ceria',          'VERIFIKASI', '{}'),
  ('SD',    'PPDB-2728-SD-00003',    'Rafael Simanjuntak', '9981000003', 'MEDAN',        DATE '2020-02-08', 'L', 'KRISTEN', 'Jl. Kapten Rahmad Buddin No. 8',      '081299810003', 'Bintang Simanjuntak','Rospita Sihombing','Teknisi',         'Perawat',          'TK Kasih Ibu',            'DITERIMA',   '{}'),
  ('SD',    'PPDB-2728-SD-00004',    'Salsabila Zahra',    '9981000004', 'BINJAI',       DATE '2021-01-19', 'P', 'ISLAM',   'Jl. Marelan V No. 40, Medan',         '081299810004', 'Fajar Nugroho',     'Ayu Puspita',       'Pedagang',        'Ibu Rumah Tangga', 'PAUD Melati',             'DITOLAK',    '{}'),
  -- SMP (calon kelas 7, lahir 2014)
  ('SMP',   'PPDB-2728-SMP-00001',   'Dimas Saputra',      '9982000001', 'MEDAN',        DATE '2014-04-12', 'L', 'ISLAM',   'Jl. Marelan VII No. 17, Medan',       '081299820001', 'Slamet Widodo',     'Sri Rahayu',        'Sopir',           'Penjahit',         'SDN 060901 Medan',        'DAFTAR',     '{}'),
  ('SMP',   'PPDB-2728-SMP-00002',   'Keisya Ramadhani',   '9982000002', 'DELI SERDANG', DATE '2014-08-03', 'P', 'ISLAM',   'Jl. Veteran Helvetia No. 55',         '081299820002', 'Irwan Syahputra',   'Nurlaila Harahap',  'Karyawan Swasta', 'Ibu Rumah Tangga', 'SD Swasta Pertiwi',       'VERIFIKASI', '{}'),
  ('SMP',   'PPDB-2728-SMP-00003',   'Bima Kurniawan',     '9982000003', 'MEDAN',        DATE '2014-06-18', 'L', 'ISLAM',   'Jl. Marelan IX No. 9, Medan',         '081299820003', 'Eko Kurniawan',     'Yuni Astuti',       'PNS',             'Bidan',            'SD Bina Taruna',          'DITERIMA',   '{}'),
  ('SMP',   'PPDB-2728-SMP-00004',   'Kevin Situmorang',   '9982000004', 'MEDAN',        DATE '2014-11-27', 'L', 'KRISTEN', 'Jl. Karya Cilincing No. 32, Medan',   '081299820004', 'Parlindungan S.',   'Martha Napitupulu', 'Wiraswasta',      'Pedagang',         'SDN 060912 Medan',        'DITOLAK',    '{}'),
  -- MTS (calon kelas 7, lahir 2014)
  ('MTS',   'PPDB-2728-MTS-00001',   'Farhan Al-Ghifari',  '9983000001', 'MEDAN',        DATE '2014-03-22', 'L', 'ISLAM',   'Jl. Pasar II Barat No. 14, Medan',    '081299830001', 'Zulkifli Lubis',    'Halimah Nasution',  'Wiraswasta',      'Ibu Rumah Tangga', 'MI Al-Ikhlas Medan',      'DAFTAR',     '{}'),
  ('MTS',   'PPDB-2728-MTS-00002',   'Aisyah Humaira',     '9983000002', 'LANGKAT',      DATE '2014-07-09', 'P', 'ISLAM',   'Jl. Marelan Raya Pasar IV No. 6',     '081299830002', 'Muhammad Yusuf',    'Siti Khadijah',     'Guru',            'Ibu Rumah Tangga', 'SDN 060905 Medan',        'VERIFIKASI', '{}'),
  ('MTS',   'PPDB-2728-MTS-00003',   'Rafi Maulana',       '9983000003', 'MEDAN',        DATE '2014-05-30', 'L', 'ISLAM',   'Jl. Tanah Enam Ratus No. 21, Medan',  '081299830003', 'Hendra Maulana',    'Fitriani Siregar',  'Karyawan Swasta', 'Pedagang',         'MI Nurul Huda',           'DITERIMA',   '{}'),
  ('MTS',   'PPDB-2728-MTS-00004',   'Nabila Azzahra',     '9983000004', 'MEDAN',        DATE '2014-09-15', 'P', 'ISLAM',   'Jl. Paya Pasir No. 19, Medan',        '081299830004', 'Samsul Bahri',      'Mardiah Tanjung',   'Nelayan',         'Ibu Rumah Tangga', 'SDN 060918 Medan',        'DITOLAK',    '{}'),
  -- SMA (calon kelas 10, lahir 2011)
  ('SMA',   'PPDB-2728-SMA-00001',   'Farel Wijaya',       '9984000001', 'MEDAN',        DATE '2011-02-17', 'L', 'ISLAM',   'Jl. Marelan I No. 28, Medan',         '081299840001', 'Andi Wijaya',       'Rina Oktaviani',    'Karyawan BUMN',   'Akuntan',          'SMPN 20 Medan',           'DAFTAR',     '{}'),
  ('SMA',   'PPDB-2728-SMA-00002',   'Tiara Anggraini',    '9984000002', 'MEDAN',        DATE '2011-06-05', 'P', 'ISLAM',   'Jl. Platina Raya No. 77, Medan',      '081299840002', 'Bambang Hermanto',  'Wati Susanti',      'Wiraswasta',      'Ibu Rumah Tangga', 'SMP Bina Taruna',         'VERIFIKASI', '{}'),
  ('SMA',   'PPDB-2728-SMA-00003',   'Daniel Hutabarat',   '9984000003', 'MEDAN',        DATE '2011-04-29', 'L', 'KRISTEN', 'Jl. K.L. Yos Sudarso Km 12 No. 5',    '081299840003', 'Togar Hutabarat',   'Lina Marpaung',     'Pegawai Swasta',  'Guru',             'SMP Swasta Nusantara',    'DITERIMA',   '{}'),
  ('SMA',   'PPDB-2728-SMA-00004',   'Putri Maharani',     '9984000004', 'BINJAI',       DATE '2011-10-11', 'P', 'ISLAM',   'Jl. Marelan VI No. 63, Medan',        '081299840004', 'Joko Susilo',       'Endang Suryani',    'Pedagang',        'Ibu Rumah Tangga', 'SMPN 32 Medan',           'MUNDUR',     '{}'),
  -- SMKTR (calon kelas 10 Teknik Rekayasa, lahir 2011)
  ('SMKTR', 'PPDB-2728-SMKTR-00001', 'Bagas Prasetyo',     '9985000001', 'MEDAN',        DATE '2011-01-25', 'L', 'ISLAM',   'Jl. Marelan III No. 45, Medan',       '081299850001', 'Agus Prasetyo',     'Siti Maryam',       'Mekanik',         'Ibu Rumah Tangga', 'SMPN 24 Medan',           'DAFTAR',     '{"pilihan_jurusan":"TKR"}'),
  ('SMKTR', 'PPDB-2728-SMKTR-00002', 'Ilham Ramadhan',     '9985000002', 'DELI SERDANG', DATE '2011-07-14', 'L', 'ISLAM',   'Jl. Hamparan Perak No. 12',           '081299850002', 'Sutrisno',          'Mulyani',           'Teknisi Listrik', 'Penjahit',         'MTs Bina Taruna',         'VERIFIKASI', '{"pilihan_jurusan":"TSM"}'),
  ('SMKTR', 'PPDB-2728-SMKTR-00003', 'Rizki Ananda',       '9985000003', 'MEDAN',        DATE '2011-05-03', 'L', 'ISLAM',   'Jl. Marelan VIII No. 31, Medan',      '081299850003', 'Darmawan',          'Ningsih Lestari',   'Karyawan Pabrik', 'Ibu Rumah Tangga', 'SMP Bina Taruna',         'DITERIMA',   '{"pilihan_jurusan":"TKR"}'),
  ('SMKTR', 'PPDB-2728-SMKTR-00004', 'Yoga Pratama',       '9985000004', 'MEDAN',        DATE '2011-08-22', 'L', 'ISLAM',   'Jl. Labuhan Deli No. 18, Medan',      '081299850004', 'Suparman',          'Sumiati',           'Sopir',           'Pedagang',         'SMPN 39 Medan',           'DITOLAK',    '{"pilihan_jurusan":"TSM"}'),
  -- SMKBM (calon kelas 10 Bisnis Manajemen, lahir 2011)
  ('SMKBM', 'PPDB-2728-SMKBM-00001', 'Intan Permata',      '9986000001', 'MEDAN',        DATE '2011-03-08', 'P', 'ISLAM',   'Jl. Marelan IV No. 22, Medan',        '081299860001', 'Surya Dharma',      'Melati Sari',       'Karyawan Swasta', 'Ibu Rumah Tangga', 'SMPN 20 Medan',           'DAFTAR',     '{"pilihan_jurusan":"AKL"}'),
  ('SMKBM', 'PPDB-2728-SMKBM-00002', 'Cindy Veronica',     '9986000002', 'MEDAN',        DATE '2011-09-19', 'P', 'KRISTEN', 'Jl. Marelan II No. 50, Medan',        '081299860002', 'Ronald Pasaribu',   'Ester Silaban',     'Wiraswasta',      'Pegawai Bank',     'SMP Swasta Karya',        'VERIFIKASI', '{"pilihan_jurusan":"PM"}'),
  ('SMKBM', 'PPDB-2728-SMKBM-00003', 'Aulia Rahma',        '9986000003', 'MEDAN',        DATE '2011-06-28', 'P', 'ISLAM',   'Jl. Pasar I Tengah No. 16, Medan',    '081299860003', 'Hasibuan',          'Nurhayati',         'Pedagang',        'Ibu Rumah Tangga', 'SMP Bina Taruna',         'DITERIMA',   '{"pilihan_jurusan":"AKL"}'),
  ('SMKBM', 'PPDB-2728-SMKBM-00004', 'Fikri Hakim',        '9986000004', 'MEDAN',        DATE '2011-12-04', 'L', 'ISLAM',   'Jl. Marelan X No. 37, Medan',         '081299860004', 'Lukman Hakim',      'Rosmawati',         'Karyawan Swasta', 'Ibu Rumah Tangga', 'SMPN 41 Medan',           'DITOLAK',    '{"pilihan_jurusan":"PM"}')
) AS d(
  kode_jenjang, no_pendaftaran, nama_lengkap, nisn, tempat_lahir, tanggal_lahir, jk, agama,
  alamat, no_hp_ortu, nama_ayah, nama_ibu, pekerjaan_ayah, pekerjaan_ibu, asal_sekolah, status_pendaftaran, data_tambahan
)
WHERE EXISTS (
  SELECT 1 FROM schema_yayasan.ppdb_periode per
  WHERE per.id = pg_temp.uid('siakad-sintetis:ppdb:periode:2728:' || d.kode_jenjang || ':G1')
)
ON CONFLICT (no_pendaftaran) DO NOTHING;

-- ─── 3. Hasil seleksi PPDB (12 baris: DITERIMA, DITOLAK, dan CADANGAN) ────────────────────────────────────────
INSERT INTO schema_yayasan.ppdb_seleksi (id, id_ppdb_pendaftar, nilai_seleksi, hasil, catatan, id_penilai)
SELECT
  pg_temp.uid('siakad-sintetis:ppdb:seleksi:' || s.no_pendaftaran),
  pd.id,
  s.nilai_seleksi,
  s.hasil,
  s.catatan,
  adm.id
FROM (VALUES
  ('PPDB-2728-SD-00003',    'sd.admin',    90.00::numeric, 'DITERIMA', 'Memenuhi syarat usia dan kesiapan belajar'),
  ('PPDB-2728-SD-00004',    'sd.admin',    58.00::numeric, 'DITOLAK',  'Usia calon siswa belum mencapai batas minimal'),
  ('PPDB-2728-SMP-00003',   'smp.admin',   91.50::numeric, 'DITERIMA', 'Lulus seleksi berkas dan tes penempatan'),
  ('PPDB-2728-SMP-00004',   'smp.admin',   60.00::numeric, 'DITOLAK',  'Nilai seleksi belum memenuhi batas kelulusan'),
  ('PPDB-2728-MTS-00003',   'mts.admin',   89.00::numeric, 'DITERIMA', 'Lulus seleksi akademik dan baca Al-Quran'),
  ('PPDB-2728-MTS-00004',   'mts.admin',   59.50::numeric, 'DITOLAK',  'Belum memenuhi ambang batas seleksi'),
  ('PPDB-2728-SMA-00003',   'sma.admin',   92.50::numeric, 'DITERIMA', 'Lulus seleksi jalur reguler'),
  ('PPDB-2728-SMA-00004',   'sma.admin',   74.00::numeric, 'CADANGAN', 'Pendaftar mengundurkan diri sebelum daftar ulang'),
  ('PPDB-2728-SMKTR-00003', 'smktr.admin', 88.50::numeric, 'DITERIMA', 'Lulus tes minat bakat kompetensi TKR'),
  ('PPDB-2728-SMKTR-00004', 'smktr.admin', 61.00::numeric, 'DITOLAK',  'Belum memenuhi syarat nilai seleksi jurusan'),
  ('PPDB-2728-SMKBM-00003', 'smkbm.admin', 90.50::numeric, 'DITERIMA', 'Lulus tes kompetensi dasar Akuntansi (AKL)'),
  ('PPDB-2728-SMKBM-00004', 'smkbm.admin', 62.00::numeric, 'DITOLAK',  'Belum memenuhi ambang batas seleksi jurusan')
) AS s(no_pendaftaran, admin_user, nilai_seleksi, hasil, catatan)
JOIN schema_yayasan.ppdb_pendaftar pd ON pd.no_pendaftaran = s.no_pendaftaran
LEFT JOIN schema_yayasan.users adm ON adm.username = s.admin_user AND adm.deleted_at IS NULL
ON CONFLICT (id) DO NOTHING;

-- ─── 4. Amankan sequence nomor pendaftaran publik agar mulai dari >= 00101 ────────────────────────────────────
DO $$
DECLARE
  v_last bigint;
BEGIN
  IF to_regclass('schema_yayasan.seq_ppdb_pendaftaran') IS NOT NULL THEN
    SELECT last_value INTO v_last FROM schema_yayasan.seq_ppdb_pendaftaran;
    IF v_last < 100 THEN
      PERFORM setval('schema_yayasan.seq_ppdb_pendaftaran', 100, true);
    END IF;
  END IF;
END $$;
