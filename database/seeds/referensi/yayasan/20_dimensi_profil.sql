-- database/seeds/referensi/yayasan/20_dimensi_profil.sql (F1-08, Bayu). Dijalankan pada schema_yayasan. IDEMPOTEN.
-- 8 dimensi profil lulusan dan 24 subdimensi untuk kokurikuler 2025 (erd.md §8.3, D22).
-- Sumber: docs/02_arsitektur/spesifikasi-msbd/01-TEMUAN-REFERENSI.md §3.3 (Excel sheet KOKUR, LINTAS, 7 KAIH, CARA LAIN).
--
-- SEMENTARA: nama dimensi dan daftar subdimensi berasal dari Excel sekolah, belum dicocokkan dengan regulasi resmi.
-- Pemilik pencocokan: Vasha (catatan di 01-TEMUAN §3.3). Excel tidak memuat "membaca" di dimensi KOMUNIKASI,
-- padahal kemungkinan ada di regulasi: tambahkan sebagai subdimensi urutan 4 bila regulasi memuatnya.
-- Kunci subdimensi adalah (kode_dimensi, urutan), jadi mengubah nama tidak membuat baris ganda; menambah subdimensi
-- cukup dengan urutan baru.
INSERT INTO dimensi_profil (kode, nama, urutan) VALUES
  ('IMAN',      'Keimanan dan Ketakwaan terhadap Tuhan YME', 1),
  ('WARGA',     'Kewargaan',                                 2),
  ('NALAR',     'Penalaran Kritis',                          3),
  ('KREATIF',   'Kreativitas',                               4),
  ('KOLAB',     'Kolaborasi',                                5),
  ('MANDIRI',   'Kemandirian',                               6),
  ('SEHAT',     'Kesehatan',                                 7),
  ('KOMUNIKASI','Komunikasi',                                8)
ON CONFLICT (kode) DO NOTHING;

INSERT INTO subdimensi_profil (kode_dimensi, nama, urutan) VALUES
  ('IMAN',      'Hubungan dengan Tuhan Yang Maha Esa',                1),
  ('IMAN',      'Hubungan dengan sesama manusia',                     2),
  ('IMAN',      'Hubungan dengan lingkungan alam',                    3),
  ('WARGA',     'Kewargaan lokal',                                    1),
  ('WARGA',     'Kewargaan nasional',                                 2),
  ('WARGA',     'Kewargaan global',                                   3),
  ('NALAR',     'Penyampaian argumentasi',                            1),
  ('NALAR',     'Pengambilan keputusan',                              2),
  ('NALAR',     'Penyelesaian masalah',                               3),
  ('KREATIF',   'Menemukan dan membuat gagasan baru',                 1),
  ('KREATIF',   'Fleksibilitas berpikir',                             2),
  ('KREATIF',   'Menghasilkan karya',                                 3),
  ('KOLAB',     'Peduli',                                             1),
  ('KOLAB',     'Berbagi',                                            2),
  ('KOLAB',     'Kerja sama',                                         3),
  ('MANDIRI',   'Bertanggung jawab',                                  1),
  ('MANDIRI',   'Kepemimpinan',                                       2),
  ('MANDIRI',   'Pengembangan diri',                                  3),
  ('SEHAT',     'Hidup bersih dan sehat',                             1),
  ('SEHAT',     'Kebugaran/kesehatan fisik dan mental',           2),
  ('SEHAT',     'Kesehatan lingkungan',                               3),
  ('KOMUNIKASI','Menyimak',                                           1),
  ('KOMUNIKASI','Berbicara',                                          2),
  ('KOMUNIKASI','Menulis',                                            3)
ON CONFLICT (kode_dimensi, urutan) DO NOTHING;
