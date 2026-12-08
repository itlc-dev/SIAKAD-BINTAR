-- database/sql/yayasan/10_referensi_dasar.sql (F1-05, Yosua). IDEMPOTEN: INSERT ... ON CONFLICT DO UPDATE/NOTHING.
-- Data referensi yang WAJIB ada di setiap lingkungan (dev, uji, produksi): 16 role, 6 unit jenjang (+ DEMO nonaktif), dan aktor SYSTEM.
-- DEVELOPER (PRM-01 / K-02): di atas SUPER_ADMIN (level 110), hanya dibuat lewat bootstrap/SQL; baca semua audit log, bulk generate,
-- dan rollback, tanpa hak tulis uang maupun nilai.
-- YAYASAN (level 95): pengurus/pimpinan yayasan lintas jenjang, non-bypass (hanya Portal Yayasan: dasbor, keuangan, pengaduan yayasan,
-- pengumuman/kalender yayasan, dan audit log baca-saja; tanpa manajemen user/role dan tanpa akses portal unit jenjang).
-- SEKRETARIS_KELAS (KEP-25, 2026-11-19): akun khusus yang mengisi absensi harian satu rombel. Diberikan dan dicabut otomatis saat
-- akun ditautkan/dilepas dari rombel.id_user_sekretaris (modul kelas), seperti WALI_KELAS.
-- Bukan data dummy. Data sintetis dan akun demo ada di database/seeds/ (F1-08, Bayu).
-- Nilai role mengikuti ROLE_LIST di packages/shared-types/src/tenant.ts. Jangan ubah nama tanpa mengubah ROLE_LIST.

INSERT INTO roles (nama_role, deskripsi, level_hierarki) VALUES
  ('DEVELOPER',            'Pengembang sistem: audit log lintas jenjang, bulk generate, rollback (tanpa hak tulis uang/nilai)', 110),
  ('SUPER_ADMIN',          'Administrator sistem penuh lintas semua jenjang dan manajemen user/role', 100),
  ('YAYASAN',              'Pengurus atau pimpinan yayasan: pemantauan dasbor, keuangan, pengaduan, pengumuman, kalender, dan audit lintas jenjang', 95),
  ('ADMIN_JENJANG',        'Administrator satu atau beberapa jenjang',      90),
  ('KEPALA_SEKOLAH',       'Kepala sekolah',                                80),
  ('WAKIL_KEPALA_SEKOLAH', 'Wakil kepala sekolah',                          70),
  ('STAF_TU',              'Staf tata usaha',                               50),
  ('PUSTAKAWAN',           'Pustakawan perpustakaan yayasan lintas jenjang',  50),
  ('BENDAHARA',            'Bendahara',                                     50),
  ('KASIR',                'Kasir pembayaran',                              40),
  ('GURU_BK',              'Guru bimbingan konseling',                      40),
  ('WALI_KELAS',           'Wali kelas',                                    40),
  ('GURU',                 'Guru mata pelajaran',                           30),
  ('SEKRETARIS_KELAS',     'Sekretaris kelas: mengisi absensi harian rombelnya', 20),
  ('SISWA',                'Siswa',                                         10),
  ('ORANG_TUA',            'Orang tua atau wali siswa',                     10)
ON CONFLICT (nama_role) DO UPDATE
  SET deskripsi = EXCLUDED.deskripsi,
      level_hierarki = EXCLUDED.level_hierarki;

-- SEMENTARA: nama resmi unit belum diterima dari yayasan (PREREQUISITES). Pemilik: Nabil. Ganti lewat PATCH /unit-jenjang/:id.
INSERT INTO unit_jenjang (kode_jenjang, nama_jenjang) VALUES
  ('SD',  'Sekolah Dasar'),
  ('SMP', 'Sekolah Menengah Pertama'),
  ('MTS', 'Madrasah Tsanawiyah'),
  ('SMA', 'Sekolah Menengah Atas'),
  ('SMKTR', 'SMK Teknik Rekayasa (TR)'),
  ('SMKBM', 'SMK Bisnis Manajemen (BM)')
ON CONFLICT (kode_jenjang) DO NOTHING;

-- DEMO: sekolah fiktif untuk demo dan presentasi (`demo.<domain>`). Selalu terdaftar supaya schema_demo, enum, dan routing konsisten
-- di semua lingkungan, tetapi NONAKTIF sampai seed demo (`database/seeds/demo/`) mengaktifkannya, jadi tidak tampil sebagai
-- sekolah nyata di produksi.
INSERT INTO unit_jenjang (kode_jenjang, nama_jenjang, is_active) VALUES
  ('DEMO', 'Sekolah Demo SIAKAD', false)
ON CONFLICT (kode_jenjang) DO NOTHING;

-- Dispensasi kartu ujian (KSR-03): maksimum 7 hari (keputusan tim 2026-11-19; kasir memilih 1 sampai 7 hari, sesudah itu diperpanjang
-- dengan dispensasi baru). `sp_override_kartu` menolak semua dispensasi bila nilai ini tidak ada. Hanya diisi bila belum ada, jadi nilai
-- yang diubah Super Admin lewat PATCH /unit-jenjang/:id tidak tertimpa saat db:deploy berikutnya.
UPDATE unit_jenjang
SET atribut_spesifik = atribut_spesifik || jsonb_build_object('maks_hari_dispensasi', 7)
WHERE NOT (atribut_spesifik ? 'maks_hari_dispensasi');

-- Aktor SYSTEM (scheduler, trigger, job): id tetap, SYSTEM_USER_ID di apps/backend/src/common/decorators/aktor.decorator.ts.
-- Tidak bisa login: password_hash NULL, is_active false.
INSERT INTO users (id, username, nama_lengkap, auth_provider, is_active) VALUES
  ('00000000-0000-0000-0000-000000000001', 'system', 'SYSTEM', 'LOCAL', false)
ON CONFLICT (id) DO NOTHING;
