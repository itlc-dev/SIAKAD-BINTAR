-- database/seeds/referensi/jenjang/20_interval_predikat.sql (F1-08, Bayu). Dijalankan pada tiap schema jenjang,
-- SETELAH ada semester (interval_predikat.id_semester NOT NULL). IDEMPOTEN: semester yang sudah punya interval
-- default (tingkat NULL, mapel NULL) dilewati, jadi aman dijalankan ulang setiap semester baru ditambahkan.
-- Rancangan: erd.md §8.4 D19. Rentang tidak boleh tumpang tindih (EXCLUDE ex_interval_predikat_tumpang, 06_kurikulum.sql).
--
-- SEMENTARA: sekolah belum menyerahkan rentang predikat resmi (Excel hanya memberi contoh KKTP 65-75). Pemakaian huruf
-- A-D mengikuti kolom predikat varchar(2). Sekolah mengubahnya lewat PUT /kurikulum/interval-predikat. Pemilik: Nabil.
-- Nilai disimpan dua desimal, jadi batas atas 89,99 dan batas bawah 90 tidak meninggalkan celah.
INSERT INTO interval_predikat (id_semester, id_mata_pelajaran, tingkat, predikat, nilai_min, nilai_maks, keterangan)
SELECT s.id, NULL, NULL, v.predikat, v.nilai_min, v.nilai_maks, v.keterangan
FROM semester s
CROSS JOIN (VALUES
  ('A', 90.00, 100.00, 'Sangat baik'),
  ('B', 80.00,  89.99, 'Baik'),
  ('C', 70.00,  79.99, 'Cukup'),
  ('D',  0.00,  69.99, 'Perlu bimbingan')
) AS v(predikat, nilai_min, nilai_maks, keterangan)
WHERE NOT EXISTS (
  SELECT 1 FROM interval_predikat ip
  WHERE ip.id_semester = s.id AND ip.id_mata_pelajaran IS NULL AND ip.tingkat IS NULL
);
